import json
from datetime import date
from pathlib import Path
import unittest

from tools.audio_update import actor_input, credit, inventory, pending, read, reconcile
from tools.import_archive import merge_collection, normalize


class AudioUpdate(unittest.TestCase):
    def test_incremental(self):
        posts = {'a': None, 'b': None, 'c': None, 'd': {'status': 'Stream only'}}
        index = {'a': {'status': 'Named song'}, 'b': {'status': 'No response'}}
        self.assertEqual(pending(posts, index), ['c'])
        self.assertEqual(pending(posts, index, True), ['b', 'c'])
        job = actor_input(['c'])
        self.assertTrue(job['includeMusicData'])
        self.assertEqual(job['username'], ['https://www.instagram.com/p/c/'])
        row = dict(shortCode='c', inputUrl=job['username'][0], audioUrl='secret')
        updated = reconcile(index, ['c'], [row], date.today())
        self.assertNotIn('secret', json.dumps(updated))
        self.assertEqual(pending(posts, updated), [])
        self.assertEqual(reconcile(index, ['c'], [], date.today()), index)
        for bad in [[row,row], [dict(row, shortCode='a')], [dict(row, error='aborted')]]:
            with self.assertRaises(ValueError):
                reconcile(index, ['c'], bad, date.today())

    def test_categories(self):
        self.assertIsNone(credit({}))
        self.assertEqual(credit({}, True)['status'], 'No credit returned')
        self.assertEqual(credit(dict(musicInfo=dict(should_mute_audio=True)))['status'], 'Unavailable')
        self.assertEqual(credit(dict(musicInfo=dict(uses_original_audio=True, audio_id='0'))),
                         dict(status='Original audio', title='', credit=''))
        url = 'https://www.instagram.com/p/foo/'
        for error, status in [('private', 'Restricted'), ('not_found', 'Not found')]:
            result = reconcile({}, ['foo'], [dict(error=error,inputUrl=url)], date.today())
            self.assertEqual(result['foo']['status'], status)

    def test_import_and_merge(self):
        post = dict(shortcode='song', user_posted='sample')
        track = dict(song_name='Tree', artist_name='Artist', audio_id=1234567890123456789)
        first, _ = normalize([dict(post,musicInfo=track,audioUrl='secret')], [])
        other, _ = normalize([post], [])
        merged = merge_collection(first, other)
        self.assertNotIn('secret', json.dumps(merged))
        self.assertEqual(merged['posts'][0]['audioLookup'],
                         dict(status='Named song', title='Tree', credit='Artist', id=str(track['audio_id'])))

    def test_archive(self):
        folder = Path('docs/data')
        posts = inventory(folder)
        index = read(folder / 'audio-provenance.json')
        self.assertTrue(posts)
        self.assertEqual(index['DhBt0wZE6vg']['title'], 'Dragon Tree')
        self.assertEqual(len(posts), sum(1 for k,v in posts.items() if v or k in index)
                         + len(pending(posts, index)))
