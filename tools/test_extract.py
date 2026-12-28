"""Tests for extract.py. Run: python3 -m unittest discover -s tools"""
import unittest

import extract as ex


class Markup(unittest.TestCase):
    def html(self, text):
        return ex.to_html(text, [])

    def test_semicolon_after_a_call_is_not_printed(self):
        self.assertEqual(self.html('#emph[conduit];; +1'), '<em>conduit</em>; +1')

    def test_true_minus_and_diacritics_survive(self):
        self.assertEqual(self.html('#emph[exhausted −2] Sōma'), '<em>exhausted −2</em> Sōma')

    def test_escapes_dashes_and_html(self):
        self.assertEqual(self.html(r'\[PC\] 1--2 --- a & b'), '[PC] 1–2 — a &amp; b')

    def test_references_keep_their_supplement(self):
        self.assertEqual(self.html('@a-b[§]--@c[] (@d).'), '{{ref:a-b|§}}–{{ref:c|}} ({{ref:d}}).')

    def test_unknown_markup_is_refused(self):
        with self.assertRaises(ex.ParseError):
            self.html('#text(red)[x]')


class Rules(unittest.TestCase):
    def test_every_module_named_is_listed(self):
        self.assertEqual(ex.named_modules('With Module C or E, and later Module B.'), ['B', 'C', 'E'])
        self.assertEqual(ex.named_modules('Modules A, B and D; see Module C.6. A module can help.'), ['A', 'B', 'C', 'D'])

    def edges(self, text):
        return [[o['note'], *o['edge'].values()] for o in ex.edge_options(text)]

    def test_edge_choices_follow_the_rule(self):
        self.assertEqual(self.edges('Sōma 2, plus 1 in Mētis or Pneuma'), [['', 2, 1, 0, 0], ['', 2, 0, 0, 1]])
        self.assertEqual(self.edges('Sōma 1, Mētis 1, plus 1 in any pool'),
                         [['', 2, 1, 0, 0], ['', 1, 2, 0, 0], ['', 1, 1, 1, 0], ['', 1, 1, 0, 1]])
        adept = self.edges('Pneuma 2 (Arcana Adepts) or Psychē 2 (Tech Adepts), plus 1 in any other pool')
        self.assertEqual(len(adept), 6)
        self.assertIn(['Tech Adepts', 0, 0, 2, 1], adept)


if __name__ == '__main__':
    unittest.main()
