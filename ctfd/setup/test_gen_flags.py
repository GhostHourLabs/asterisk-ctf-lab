#!/usr/bin/env python3
"""Tests for gen_flags.py. Standard library only: python3 test_gen_flags.py"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_flags as g  # noqa: E402

SECRET = "unit-test-secret-not-for-use"


class DnaFlags(unittest.TestCase):
    def test_base_mapping(self):
        self.assertEqual(g.encode(bytes([0b00011011])), "ATGC")

    def test_only_every_5th_and_8th_base_changes(self):
        for base in g.BASES:
            strand = base * 80
            changed = {i for i, (a, b) in enumerate(zip(strand, g.mutate(strand)), 1) if a != b}
            want = {i for i in range(1, 81) if i % 5 == 0 or i % 8 == 0}
            self.assertEqual(changed, want)

    def test_mutation_rules(self):
        m = g.mutate("ATGCA" "TGA" + "A" * 32)
        self.assertEqual(m[4], "T")    # 5th: A complemented
        self.assertEqual(m[7], "G")    # 8th: A transition
        self.assertEqual(m[39], "C")   # 40th: A -> T (complement) -> C (transition)

    def test_round_trip(self):
        data = bytes(range(256))
        self.assertEqual(g.decode(g.mutate(g.mutate(g.encode(data)))), data)

    def test_flag_shape_and_verify(self):
        flag = g.flag_for(SECRET, "recon")
        self.assertRegex(flag, r"^FLAG\{[ATGC]{24}\}$")
        self.assertTrue(g.verify(SECRET, "recon", flag))
        self.assertFalse(g.verify(SECRET, "cti", flag))
        self.assertFalse(g.verify(SECRET + "x", "recon", flag))
        self.assertFalse(g.verify(SECRET, "recon", "FLAG{ATGC}"))

    def test_rotation_changes_every_flag(self):
        slugs = ["recon", "cti", "srtp_sdes", "srtp_dtls", "replay"]
        old = {g.flag_for(SECRET, s) for s in slugs}
        new = {g.flag_for(SECRET + "-2", s) for s in slugs}
        self.assertEqual(len(old | new), 10)

    def test_render_and_blank(self):
        text = "a @@CTF_FLAG:recon@@ b"
        self.assertEqual(g.render(text, SECRET), f"a {g.flag_for(SECRET, 'recon')} b")
        self.assertEqual(g.blank(text), "a not-provisioned b")

    def test_bad_secrets_rejected(self):
        for bad in ("", "short", "has spaces in the secret", "quote'quote'quote'quote"):
            with self.assertRaises(ValueError):
                g.flag_for(bad, "recon")


if __name__ == "__main__":
    unittest.main()
