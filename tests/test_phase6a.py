import unittest
from tools.phase6a import TARGETS, URLS, stage, threads, link_verified
from tools import upload_phase6a as uploader
from unittest.mock import patch
from pathlib import Path


class TestRecovery(unittest.TestCase):
    def test_parent_and_duplicate(self):
        child = dict(id='2',text='reply')
        parent = dict(id='1',text='parent',postUrl=URLS[0],replies=[child])
        linked = dict(child,postUrl=URLS[0],parentCommentUrl=URLS[0]+'c/1/')
        records = threads([parent,linked])[next(iter(TARGETS))]
        self.assertEqual(len(records),2)
        self.assertEqual(records['2']['parentCommentId'],'1')
        with self.assertRaises(ValueError):
            threads([linked])
        with self.assertRaises(ValueError):
            threads([parent,dict(linked,postUrl=URLS[1])])

    def test_full_batch(self):
        date='2026-12-30T00:00:00Z'
        media=dict(type='Image',displayUrl='https://example.cdninstagram.com/item.jpg')
        rows=[dict(media,shortCode=k,url=u,id=str(i),ownerUsername=TARGETS[k],
                   timestamp=date,commentsCount=0) for i,(k,u) in enumerate(zip(TARGETS,URLS))]
        rows[0].update(type='Video',videoUrl='https://example.cdninstagram.com/v.mp4',
                       musicInfo=dict(song_name='Song',artist_name='Name',audio_id='1234567890123456789'))
        rows[1].update(type='Sidecar',childPosts=[dict(media,id='12'),dict(media,id='13')])
        archive, downloads, audit = stage(rows,[],date)
        self.assertEqual(len(downloads),6)
        self.assertEqual(archive[0]['audioLookup']['id'],'1234567890123456789')
        self.assertNotIn('cdninstagram',str(archive))
        receipts=[dict(stem=d['stem'],id=d['id'],bytes=100,sha256='f'*64,
                       key='phase-6a-v1/'+d['stem']+('.mp4' if d['video'] else '.jpg')) for d in downloads]
        self.assertEqual(link_verified(archive,receipts)[1]['media'][1]['localPath'],
                         'media/phase-6a-v1/DQpn9VvEqR2-01.jpg')
        with self.assertRaises(ValueError):
            link_verified(archive,receipts[:-1])
        with self.assertRaises(ValueError):
            stage(rows[:-1],[],date)

    @patch.object(uploader.time,'sleep')
    @patch.object(uploader,'aws')
    def test_receipts(self,aws,sleep):
        with patch.object(uploader,'get',return_value=b'valid'):
            self.assertEqual(uploader.publish(Path('sample.jpg'),b'valid')['bytes'],5)
            self.assertIn('--if-none-match',aws.call_args.args)
        with patch.object(uploader,'get',return_value=b'changed'):
            with self.assertRaises(ValueError):
                uploader.publish(Path('sample.jpg'),b'valid')
        with self.assertRaises(ValueError):
            uploader.validate(b'broken','mp4')
