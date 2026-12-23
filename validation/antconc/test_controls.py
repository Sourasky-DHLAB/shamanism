"""Offline regression tests for the reference and comparison adapters."""
import tempfile
import unittest
from pathlib import Path
from collections import Counter

import reference
import compare


class Controls(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)/'export.txt'

    def test_utf16_and_combining(self):
        self.assertEqual(list(reference.tokens('🌿Cafe\u0301 한국')), [['café',2,7,'Cafe\u0301'],['한국',8,10,'한국']])

    def test_repetition_and_boundary(self):
        result = reference.analyze({'a':'go go go', 'b':'go', 'c':'...', 'd':''})
        self.assertEqual(result['hits']['go go'],[['a',0,0,5],['a',1,3,8]])
        self.assertEqual(result['words']['go'],[4,2,1000000,200/3])

    def test_stopwords(self):
        result = reference.analyze({'a':'spirit and world'},exclude={'and'})
        self.assertEqual(result['bigrams'],{})
        self.assertEqual(result['words']['world'],[1,1,1000000/3,100])

    def test_word_table(self):
        self.path.write_text('Type\tPOS\tHeadword\tRank\tFreq\tRange\tNormFreq\tNormRange\n'
                             'mudang\t\t\t1\t15\t2\t170454.545\t0.069\n',encoding='utf-8-sig')
        self.assertEqual(compare.word_list(self.path),{'mudang':[15,2]})

    def test_distinct_unicode_entries(self):
        self.path.write_text('Type\tFreq\tRange\n무당\t2\t2\n무당\t1\t1\n',encoding='utf-8')
        self.assertEqual(len(compare.word_list(self.path)),2)

    def test_file_identity(self):
        self.path.write_text('File\tKPF\tLeft Context\tHit\tRight Context\n'
                             'a.txt\t1\t\tgo\t go\na.txt\t2\tgo \tgo\t\n',encoding='utf-8')
        self.assertEqual(compare.concordance(self.path,{'a.txt'}),Counter({'a.txt':2}))
        with self.assertRaises(ValueError):
            compare.concordance(self.path,{'wrong.txt'})

    def test_missing_is_not_zero(self):
        with self.assertRaises(FileNotFoundError):
            compare.concordance(self.path,{'a.txt'})
        self.path.with_name('export.txt.empty').write_text('No hits found',encoding='utf-8')
        self.assertEqual(compare.concordance(self.path,{'a.txt'}),Counter())


if __name__ == '__main__':
    unittest.main()
