using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity
{
    /// <summary>水しぶきと桜吹雪。頂点の移動はシェーダーで行い、毎フレームの生成を避ける。</summary>
    public sealed class GardenBreeze : MonoBehaviour
    {
        Material spray, petals, shade;
        Mesh petalMesh, shadeMesh, footMesh;
        PlayerWalker walker;
        MeshRenderer feet;

        public static void Create(MaterialLibrary lib, Transform root, Vector3 floor, MiraiCampus campus)
        {
            var shader = Shader.Find("MiraiToon/GardenBreeze");
            if (shader == null || !shader.isSupported) return;
            var owner = root.gameObject.AddComponent<GardenBreeze>();
            owner.ContactShadows(shader, root, floor, campus);
            var jets = MiraiModels.Place(lib, "FountainJets", root, floor, 0f, 1f, 0, ShadowCastingMode.Off);
            if (jets != null)
            {
                owner.spray = new Material(shader) { name = "Fountain spray" };
                jets.GetComponent<MeshRenderer>().sharedMaterial = owner.spray;
            }

            const int count = 144;
            var b = new MeshBuilder { computeTangents = false };
            var rand = new System.Random(2127);
            float Sample() => (float)rand.NextDouble();
            for (int i = 0; i < count; i++)
            {
                // One card carries a unique phase and fall rate. It unfolds in camera space.
                var p = new Vector3((Sample() - .5f) * 11f, 0f, Sample() * 27f);
                float size = Mathf.Lerp(.023f, .065f, Sample());
                b.VertexUV2 = new Vector2(Sample(), .087f + .067f * Sample());
                b.AddCard(p, Vector3.right * size, Vector3.up * size, Vector2.zero, Vector2.one, 0,
                    Vector3.up, Vector3.up, Vector3.up, Vector3.up);
            }
            owner.petalMesh = b.ToMesh("Cherry drift", out _);
            owner.petalMesh.bounds = new Bounds(new Vector3(0f, 3f, 13.5f), new Vector3(21f, 8f, 36f));
            owner.petals = new Material(shader) { name = "Sakura petals" };
            owner.petals.EnableKeyword("_PETALS");
            for (int i = 1; i <= 3; i++)
            {
                var go = new GameObject("Cherry drift");
                go.transform.SetParent(root, false);
                var rot = Quaternion.Euler(0f, i * 90f, 0f);
                go.transform.SetPositionAndRotation(campus.W(0f, 0f) + rot * Vector3.forward * 38f, rot);
                go.AddComponent<MeshFilter>().sharedMesh = owner.petalMesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = owner.petals;
                mr.shadowCastingMode = ShadowCastingMode.Off;
                mr.receiveShadows = false;
            }
        }

        // A single draw for soft contact under the fountain, seats, pots and the entrance beds.
        // Unlike the sun shadow these narrow gradients remain visible in the shade.
        void ContactShadows(Shader shader, Transform root, Vector3 floor, MiraiCampus c)
        {
            var b = new MeshBuilder { computeTangents = false };
            void Oval(Vector3 p, Vector3 across, Vector3 along)
            {
                b.AddCard(p, across, along, Vector2.zero, Vector2.one, 0,
                    Vector3.up, Vector3.up, Vector3.up, Vector3.up);
            }
            for (int k = 0; k < 8; k++)
            {
                float angle = 22.5f + 45f * k;
                var rot = Quaternion.Euler(0f, angle, 0f);
                var l = floor + Vector3.up * .008f;
                Oval(l + rot * Vector3.forward * MiraiPlaza.BenchR, rot * Vector3.right * 2.75f, rot * Vector3.forward * .95f);
                for (int s = -1; s <= 1; s += 2)
                {
                    Vector3 dir = Quaternion.Euler(0f, angle + 10.5f * s, 0f) * Vector3.forward;
                    Oval(l + dir * 13.9f, Vector3.right * .88f, Vector3.forward * .88f);
                }
            }
            for (int k = 0; k < 4; k++)
            {
                var rot = Quaternion.Euler(0f, 90f * k, 0f);
                for (int i = 0; i < 3; i++)
                for (int s = -1; s <= 1; s += 2)
                {
                    var p = c.W(0f, 0f) + Vector3.up * .012f + rot * new Vector3(s * 3.94f, 0f, c.Half - 11.5f - 9f * i);
                    Oval(p, rot * Vector3.right * 1.35f, rot * Vector3.forward * 4.32f);
                }
            }
            // WebGL omits leaf shadow casters. Batch the ground contacts with existing shade.
            foreach (var plant in Foliage.RootShadows)
            {
                if (Mathf.Abs(plant.center.y - c.W(0f, 0f).y) > .001f) continue;
                Oval(plant.center + Vector3.up * .006f, Vector3.right * plant.radius, Vector3.forward * plant.radius);
            }
            // Radial falloff uses a separate UV range for the wide basin.
            b.AddCard(floor + Vector3.up * .022f, Vector3.right * 7.24f, Vector3.forward * 7.24f,
                new Vector2(2f, 0f), new Vector2(3f, 1f), 0, Vector3.up, Vector3.up, Vector3.up, Vector3.up);
            shadeMesh = b.ToMesh("Garden contact", out _);
            shade = new Material(shader) { name = "Garden contact" };
            shade.EnableKeyword("_CONTACT");
            var go = new GameObject("Garden contact");
            go.transform.SetParent(root, false);
            go.AddComponent<MeshFilter>().sharedMesh = shadeMesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = shade;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        void Start()
        {
            walker = GetComponentInParent<FutureCityBootstrap>()?.GetComponentInChildren<PlayerWalker>();
            if (walker == null || shade == null) return;
            var b = new MeshBuilder { computeTangents = false };
            b.AddCard(Vector3.up * .004f, Vector3.right * .36f, Vector3.forward * .28f,
                Vector2.zero, Vector2.one, 0, Vector3.up, Vector3.up, Vector3.up, Vector3.up);
            footMesh = b.ToMesh("Foot contact", out _);
            var go = new GameObject("Foot contact");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = footMesh;
            feet = go.AddComponent<MeshRenderer>();
            feet.sharedMaterial = shade;
            feet.shadowCastingMode = ShadowCastingMode.Off;
            feet.receiveShadows = false;
            feet.enabled = false;
        }

        void LateUpdate()
        {
            if (feet == null) return;
            feet.enabled = walker != null && walker.HasFootContact;
            if (feet.enabled)
                feet.transform.SetPositionAndRotation(walker.transform.position, Quaternion.Euler(0f, walker.BodyYaw, 0f));
        }

        void OnDestroy()
        {
            if (footMesh != null) Destroy(footMesh);
            if (spray != null) Destroy(spray);
            if (petals != null) Destroy(petals);
            if (petalMesh != null) Destroy(petalMesh);
            if (shade != null) Destroy(shade);
            if (shadeMesh != null) Destroy(shadeMesh);
        }
    }
}
