using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity
{
    /// <summary>広場から門・交流室・湖へ続く道。座席や部屋の判定には触れない。</summary>
    public static class GardenPromenade
    {
        static readonly Vector3 Up = Vector3.up;
        static readonly Color32 Brass = new Color32(243, 149, 42, 255);
        static readonly Color32 Porcelain = new Color32(255, 255, 255, 255);
        static readonly int[] Rose = { Foliage.Pink, Foliage.Pink, Foliage.White, Foliage.Yellow };
        static readonly int[] Violet = { Foliage.Purple, Foliage.White, Foliage.Purple, Foliage.Pink };

        // Avenues runs while the campus mesh and foliage batches are still open.
        public static void Avenues(MiraiCampus c, MeshBuilder solid, MeshBuilder fx)
        {
            foreach (var g in c.Gates)
            {
                var p = MiraiCampus.GateLocal(g.feature);
                var dir = new Vector3(p.x, 0f, p.y).normalized;
                var side = Vector3.Cross(Up, dir);
                int sign = (int)MiraiCampus.FeatureSign(g.feature);
                Vector3 ground = c.W(0f, 0f) + Up * .085f;
                for (int s = -1; s <= 1; s += 2)
                {
                    Vector3 edge = ground + side * (s * 2.49f);
                    // Leave a clean break on either side of the circular threshold.
                    Stripe(fx, edge + dir * 18.2f, edge + dir * (p.magnitude - 1.6f), sign);
                    Stripe(fx, edge + dir * (p.magnitude + 1.6f), edge + dir * (c.Half - .5f), sign);

                    // Keep the crosswalks between the pairs of cherry trees clear.
                    for (int k = 0; k < 3; k++)
                    {
                        float along = c.Half - 11.5f - k * 9f;
                        Vector3 center = c.W(0f, 0f) + dir * along + side * (s * 3.94f);
                        Border(solid, center, dir, s, k);
                    }
                }
            }
            foreach (var room in c.Rooms)
            {
                Vector3 quadrant = room.center - c.Center;
                var start = c.W(Mathf.Sign(quadrant.x) * 12.7f, Mathf.Sign(quadrant.z) * 12.7f);
                var end = room.door + Vector3.forward * (.6f * Mathf.Sign(quadrant.z));
                end.y = start.y;
                var d = (end - start).normalized;
                Orchard(solid, start, d, quadrant.x < 0 && quadrant.z < 0, quadrant.z > 0);
                // Match each pavilion's existing sign and doormat, independent of gate order.
                int sign = (int)(room.id == "learn" ? Mat.SignBlue : room.id == "story" ? Mat.SignPink :
                                 room.id == "cafe" ? Mat.SignOrange : Mat.SignGreen);
                for (int s = -1; s <= 1; s += 2)
                {
                    var edge = Vector3.Cross(Up, d) * (s * 1.48f) + Up * .055f;
                    Stripe(fx, start + edge + d * 2.9f, end + edge - d * 2.4f, sign);
                }
            }
        }

        // Stagger trees so that the approach frames the doorway instead of blocking it.
        // The southwest path shares its edges with the dome and outdoor cafe.
        static void Orchard(MeshBuilder solid, Vector3 start, Vector3 dir, bool cafeSide, bool north)
        {
            var right = Vector3.Cross(Up, dir);
            float yaw = Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg;
            for (int s = -1; s <= 1; s += 2)
            for (int i = 0; i < 4; i++)
            {
                if (cafeSide && i < 2) continue;
                // The southwest dome is on the outer (west) edge of this path.
                if (cafeSide && s > 0) continue;
                Vector3 p = start + dir * (8f + i * 9.7f + s * 1.1f) + right * (s * 4.2f);
                if (i == 0 || i == 3)
                    PropFactory.Cypress(solid, p, i == 0 ? .83f : 1.1f);
                else if (i == (s < 0 ? 1 : 2))
                {
                    if (north) PropFactory.Tree(solid, p, 1.03f, s < 0);
                    else PropFactory.Sakura(solid, p, .94f);
                }
                PropFactory.Shrub(solid, p + dir * 1.08f, 1.04f, Mat.Greenery);
                PropFactory.Shrub(solid, p - dir * .91f, .81f, north ? Mat.FlowerYellow : Mat.FlowerPink);
                var fol = Foliage.For(p);
                if (fol != null)
                    Foliage.FlowerPatch(fol, p - right * (s * 1.24f), .94f, 5f, yaw,
                        north ? Violet : Rose, 7f, Foliage.Rand(p, 223), .4f);
            }
        }

        static void Stripe(MeshBuilder b, Vector3 from, Vector3 to, int slot)
        {
            var d = (to - from).normalized;
            var side = Vector3.Cross(Up, d);
            // The two lines and the diamonds share the existing non-colliding FX mesh.
            b.AddGroundStrip(from, to, .066f, 1f, 0f, slot);
            b.VertexColor = Brass;
            b.AddGroundStrip(from + side * .15f, to + side * .15f, .022f, 1f, 0f, (int)Mat.Plaster);
            for (float a = 1.4f; a < Vector3.Distance(from, to) - .5f; a += 4.5f)
            {
                Vector3 p = from + d * a + Up * .004f;
                b.AddQuadNUV(p - d * .34f, p + side * .20f, p + d * .34f, p - side * .20f,
                    Up, Up, Up, Up, Vector2.zero, Vector2.right, Vector2.one, Vector2.up, (int)Mat.Plaster, Up);
            }
            b.VertexColor = Porcelain;
        }

        static void Border(MeshBuilder solid, Vector3 p, Vector3 dir, int s, int i)
        {
            float yaw = Mathf.Atan2(dir.x, dir.z) * Mathf.Rad2Deg;
            const int stone = (int)Mat.Plaster;
            solid.AddBox(p, new Vector3(1.36f, .28f, 5.8f), yaw, stone, stone, Vector2.one);
            solid.AddBox(p + Up * .28f, new Vector3(1.1f, .035f, 5.54f), yaw,
                (int)Mat.Soil, (int)Mat.Soil, Vector2.one);
            Vector3 tip = p + dir * 2.02f;
            var fol = Foliage.For(p);
            if (fol != null)
                Foliage.FlowerPatch(fol, p + Up * .315f - dir * .56f, 1.12f, 4.28f, yaw,
                    (i + s) % 2 == 0 ? Violet : Rose, 9f, Foliage.Rand(p, 221), .43f);
            AnimeProps.Add("PetalLantern", tip + Up * .315f, yaw, .91f, 0, true, ShadowCastingMode.Off);
        }

        public static void Lotuses(Vector3 pond)
        {
            for (int i = 0; i < 12; i++)
            {
                float a = (35f + 22f * (i % 6) + (i / 6) * 180f) * Mathf.Deg2Rad;
                float r = i % 2 == 0 ? 4.54f : 3.47f;
                Vector3 p = pond + new Vector3(Mathf.Cos(a) * r, .117f, Mathf.Sin(a) * r);
                AnimeProps.Add("Lotus", p, 137.5f * i, .84f + .11f * (i % 3), 0, true, ShadowCastingMode.Off);
            }
        }

        public static void Build(MaterialLibrary lib, MiraiCampus c, Transform root, Vector3 floor)
        {
            MiraiModels.Place(lib, "GardenCompass", root, floor + Up * .018f, 0f, 1f, 0, ShadowCastingMode.Off);
            var tower = MiraiModels.Place(lib, "SolsticeTower", root,
                c.W(0f, c.Half + 18f, CityGenerator.LandTop), 0f);
            if (tower != null)
            {
                for (int s = -1; s <= 1; s += 2)
                {
                    // Two simple bases instead of a collider over the open arch or every dial tick.
                    var foot = tower.AddComponent<CapsuleCollider>();
                    foot.center = new Vector3(6.65f * s, 2f, 0f);
                    foot.height = 4.4f;
                    foot.radius = 1.45f;
                }
                tower.AddComponent<GardenClock>().Mount(lib);
            }
            GardenBreeze.Create(lib, root, floor, c);
        }
    }
}
