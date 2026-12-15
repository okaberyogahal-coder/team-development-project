"""Asset checks independent of the Editor. Run: python tools/preview/test_garden.py"""
import unittest
from pathlib import Path

import numpy as np

import mmsh


MODELS = Path(__file__).resolve().parents[2] / "Assets/FutureCity/Resources/FutureCityModels"


def load(name):
    return mmsh.read(MODELS / (name + ".bytes"))


class GardenMeshes(unittest.TestCase):
    def test_draw_and_geometry_budget(self):
        copies = {"SolsticeTower": 1, "SolsticeHands": 4, "FountainJets": 1,
                  "GardenCompass": 1, "Lotus": 12, "PetalLantern": 24}
        total = 0
        for name, count in copies.items():
            m = load(name)
            self.assertTrue(np.isfinite(m.pos).all() and np.isfinite(m.nrm).all(), name)
            self.assertLess(m.idx.max(), m.vcount, name)
            self.assertEqual(sum(s[1] for s in m.submeshes), len(m.idx))
            self.assertTrue(all(s[1] % 3 == 0 and s[2] in {
                "Stone", "Gold", "Emissive", "EmissiveCool", "OrbGlow", "Water"
            } for s in m.submeshes))
            total += len(m.idx) // 3 * count
        self.assertLess(total, 72000)

    def test_tower_path_and_clock_clearance(self):
        tower = load("SolsticeTower").pos
        self.assertAlmostEqual(float(tower[:, 1].min()), 0, places=3)
        self.assertGreater(abs(tower[tower[:, 1] < 4, 0]).min(), 4.8)
        self.assertLess(abs(load("SolsticeHands").pos[:, 2]).max(), .10)
        self.assertGreater(tower[:, 1].max(), 35)

    def test_jets_land_inside_basin(self):
        jets = load("FountainJets")
        radius = np.linalg.norm(jets.pos[:, [0, 2]], axis=1)
        self.assertLess(radius.max(), 5.77)
        self.assertGreater(radius.min(), 1.4)
        # One material, two UV bands. No triangle interpolates between the two.
        kinds = jets.uv0[:, 1]
        self.assertEqual(set(kinds), {0, 1})
        self.assertTrue((np.ptp(kinds[jets.idx].reshape(-1, 3), axis=1) == 0).all())
        self.assertTrue(np.allclose(jets.pos[kinds == 1, 1], .459))

    def test_compass_fits_between_fountain_and_curb(self):
        pts = load("GardenCompass").pos
        radii = np.linalg.norm(pts[:, [0, 2]], axis=1)
        self.assertGreater(radii.min(), 6.3)
        self.assertLess(radii.max(), 17.4)
        self.assertTrue((pts[:, 1] == 0).all())


if __name__ == "__main__":
    unittest.main()
