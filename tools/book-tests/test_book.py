"""Checks extract.py and the saved rules data against the latest book. Run tools/get-book.mjs first, then:
python3 -m unittest discover -s tools/book-tests"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import extract as ex


class Book(unittest.TestCase):
    def test_full_source_has_no_problems(self):
        files, report, failed = ex.extract(ex.BOOK)
        self.assertFalse(failed, report)
        descriptors, playbooks = files['descriptors'], files['playbooks']
        focuses = files['focuses'] + files['focuses-module-b']
        self.assertEqual(len(descriptors), 24)
        self.assertEqual([[d['pool'] for d in descriptors].count(pool) for pool in ex.POOLS.values()], [6] * 4)
        self.assertEqual(len(files['focuses']), 23)
        self.assertEqual([len(p['abilities']) for p in playbooks], [9] * 6)
        self.assertEqual([len(f['abilities']) for f in focuses], [5] * 24)
        self.assertEqual(len(files['adversaries']), 8)
        self.assertEqual([len(a['specials']) for a in files['adversaries']], [1, 1, 1, 2, 1, 2, 2, 3])
        self.assertEqual([(f['number'], f['requiresModule']) for f in focuses if f['requiresModule']], [(19, 'B')])

    def changed(self, name, old, new):
        with tempfile.TemporaryDirectory() as folder:
            for path in ex.BOOK.glob('*.typ'):
                shutil.copy(path, folder)
            path = Path(folder) / name
            text = path.read_text(encoding='utf-8')
            self.assertIn(old, text)
            path.write_text(text.replace(old, new, 1), encoding='utf-8')
            return ex.extract(Path(folder))[1:]

    def test_descriptors_match_the_quick_reference_table(self):
        text = (ex.BOOK / 'chapter-4-descriptors.typ').read_text(encoding='utf-8')
        rows = ex.re.findall(r'^    \[(\d+)\], \[(.+?)\], \[(\w+)\], \[#emph\[(.+?)\];\], \[#emph\[(.+?)\];\],$', text, ex.re.M)
        found = [(str(d['number']), d['name'], d['pool'], *(t['name'] for t in d['tags'])) for d in ex.extract(ex.BOOK)[0]['descriptors']]
        self.assertEqual(found, [(n, name, ex.POOLS[pool], *tags) for n, name, pool, *tags in rows])

    def test_saved_files_are_up_to_date(self):
        for name, data in ex.extract(ex.BOOK)[0].items():
            saved = (ex.SAVED / f'{name}.json').read_text(encoding='utf-8')
            self.assertEqual(ex.json.loads(saved), data, name)

    def test_damage_to_the_source_is_reported(self):
        for name, old, new in (
                ('chapter-4-descriptors.typ', '- #strong[Hook:] What did you', '- #strong[Hooks:] What did you'),
                ('chapter-4-descriptors.typ', '#emph[Let Me Carry That]\n', 'A stray rule.\n\n#emph[Let Me Carry That]\n'),
                ('chapter-5.3-bellator.typ', 'plus 1 in Mētis or Pneuma', 'plus 1 in Mind'),
                ('chapter-5.3-bellator.typ', 'limit: [Once per roll.', 'limits: [Once per roll.'),
                ('chapter-5.3-bellator.typ', '    [2], [#strong[Bodyguard]', '    [2a], [#strong[Bodyguard]'),
                ('chapter-5.3-bellator.typ', '@pb-ability-notation', '@pb-missing'),
                ('chapter-5.4-furcifer.typ', '=== 4.1', 'A stray rule.\n\n=== 4.1'),
                ('chapter-adversaries-part-3.typ', 'Tell: the circling', 'Tells: the circling'),
                ('chapter-adversaries-part-3.typ', 'Dirty Trick (1)', 'Dirty Tricks (1)'),
                ('chapter-adversaries.typ', '[Brute], [Attack]', '[Brute]'),
                ('chapter-6.3-combat-focuses.typ', '- #strong[Tags:]', 'A stray rule.\n\n- #strong[Tags:]')):
            with self.subTest(new=new):
                report, failed = self.changed(name, old, new)
                self.assertTrue(failed, report)


if __name__ == '__main__':
    unittest.main()
