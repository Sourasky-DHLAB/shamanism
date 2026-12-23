"""Synthetic exports test strict comparisons independently of the desktop."""
import unittest
from pathlib import Path
import tempfile
from unittest.mock import patch
import sequences as s


class ExportChecks(unittest.TestCase):
    def test_comparison(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'out',Path(tmp)), \
                patch.object(s,'sizes',[2]),patch.object(s,'nodes',['a']),patch.object(s,'emit'):
            rows = [list('bbbbabbbb'),list('bbbba'),list('ba')]
            grams = {2:{'a b':1,'b a':3,'b b':9},
                     5:{'b b b b a':2,'a b b b b':1}}
            def check():
                return s.desktop(rows,grams,{'grams':{2:[]}})
            g = s.out/'g2.txt'
            c = s.out/'c0.txt'
            g.write_text('Type\tFreq\tRange\na b\t1\t1\nb a\t3\t3\nb b\t9\t2\n')
            c.write_text('Collocate\tFreqLR\tFreqL\tFreqR\tRange\nb\t12\t8\t4\t2\n')
            self.assertEqual(check(),0)
            c.write_text(c.read_text().replace('12\t8\t4','12\t4\t8'))
            self.assertEqual(check(),2)
            g.write_text('Type\tFreq\tRange\na b\t1\t1\n')
            self.assertEqual(check(),6)
            g.write_text(g.read_text()+'a b\t1\t1\n')
            with self.assertRaises(ValueError):
                check()


if __name__ == '__main__':
    unittest.main()
