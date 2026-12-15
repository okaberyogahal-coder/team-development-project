using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity
{
    /// <summary>南北の文字盤は同じミライフ時刻を、それぞれ正面から読める向きに表示する。</summary>
    public sealed class GardenClock : MonoBehaviour
    {
        readonly Transform[] hands = new Transform[4];
        int lastMinute = -1;

        public void Mount(MaterialLibrary lib)
        {
            for (int i = 0; i < hands.Length; i++)
            {
                bool minute = i % 2 == 1;
                float side = i < 2 ? -1f : 1f;
                Vector3 pivot = new Vector3(0f, 26.8f, side * (minute ? 1.31f : 1.16f));
                var hand = MiraiModels.Place(lib, "SolsticeHands", transform, transform.TransformPoint(pivot),
                    0f, minute ? 1f : .66f, 0, ShadowCastingMode.Off);
                if (hand != null) hands[i] = hand.transform;
            }
        }

        void Start()
        {
            Tick();
            InvokeRepeating(nameof(Tick), 1f, 1f);
        }

        void Tick()
        {
            var now = MiraiClock.Now;
            int minutes = now.Hour * 60 + now.Minute;
            if (lastMinute == minutes) return;
            lastMinute = minutes;
            for (int i = 0; i < hands.Length; i++)
            {
                float degrees = i % 2 == 0 ? minutes * .5f : now.Minute * 6f;
                if (hands[i] != null)
                    hands[i].localRotation = Quaternion.AngleAxis(i < 2 ? -degrees : degrees, Vector3.forward);
            }
        }
    }
}
