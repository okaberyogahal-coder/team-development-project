using System.Collections.Generic;
using UnityEngine;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        sealed class SpeechBubble
        {
            public string text;
            public float startedAt;
            public float expiresAt;
        }

        const float SpeechDuration = 6.5f;
        const float SpeechFadeIn = 0.18f;
        const float SpeechFadeOut = 0.85f;
        const float SpeechMaxDistance = 28f;
        const float SpeechMaxWidth = 320f;
        const float SpeechMinWidth = 84f;

        readonly Dictionary<string, SpeechBubble> speechBubbles = new Dictionary<string, SpeechBubble>();
        readonly List<string> expiredSpeechIds = new List<string>();
        readonly GUIContent reusableSpeechContent = new GUIContent();

        Texture2D speechBubbleLightTex, speechBubbleDarkTex;
        Texture2D speechTailLightTex, speechTailDarkTex;
        GUIStyle sSpeechLight, sSpeechDark;

        void ShowSpeechBubble(string senderId, string rawText)
        {
            if (string.IsNullOrEmpty(senderId) || string.IsNullOrWhiteSpace(rawText)) return;
            string safe = Plain(rawText).Trim();
            if (string.IsNullOrEmpty(safe)) return;
            if (safe.Length > 60) safe = safe.Substring(0, 60);
            float now = Time.unscaledTime;
            if (!speechBubbles.TryGetValue(senderId, out var bubble))
            {
                bubble = new SpeechBubble();
                speechBubbles[senderId] = bubble;
            }
            bubble.text = safe;
            bubble.startedAt = now;
            bubble.expiresAt = now + SpeechDuration;
        }

        void RemoveSpeechBubble(string id)
        {
            if (!string.IsNullOrEmpty(id)) speechBubbles.Remove(id);
        }

        void ClearSpeechBubbles()
        {
            speechBubbles.Clear();
        }

        void EnsureSpeechBubbleStyles()
        {
            if (sSpeechLight != null && sSpeechDark != null) return;

            var lightFill = new Color(1f, 0.996f, 0.976f, 0.97f);
            var lightBorder = new Color(0.129f, 0.306f, 0.541f, 0.92f);
            var darkFill = new Color(0.075f, 0.129f, 0.247f, 0.96f);
            var darkBorder = new Color(0.58f, 0.70f, 0.88f, 0.52f);

            speechBubbleLightTex = BuildRoundedBubbleTexture(32, 11, 2f, lightFill, lightBorder);
            speechBubbleDarkTex = BuildRoundedBubbleTexture(32, 11, 2f, darkFill, darkBorder);
            speechTailLightTex = BuildSpeechTailTexture(20, 11, lightFill, lightBorder);
            speechTailDarkTex = BuildSpeechTailTexture(20, 11, darkFill, darkBorder);

            sSpeechLight = new GUIStyle(sBody)
            {
                fontSize = 21,
                fontStyle = FontStyle.Bold,
                alignment = TextAnchor.MiddleCenter,
                wordWrap = true,
                richText = false,
                border = new RectOffset(12, 12, 12, 12),
                padding = new RectOffset(16, 16, 10, 10),
            };
            sSpeechLight.normal.background = speechBubbleLightTex;
            sSpeechLight.normal.textColor = new Color(0.082f, 0.231f, 0.471f, 1f);

            sSpeechDark = new GUIStyle(sSpeechLight);
            sSpeechDark.normal.background = speechBubbleDarkTex;
            sSpeechDark.normal.textColor = new Color(0.93f, 0.96f, 1f, 1f);
        }

        void DisposeSpeechBubbleAssets()
        {
            ClearSpeechBubbles();
            if (speechBubbleLightTex != null) { Destroy(speechBubbleLightTex); speechBubbleLightTex = null; }
            if (speechBubbleDarkTex != null) { Destroy(speechBubbleDarkTex); speechBubbleDarkTex = null; }
            if (speechTailLightTex != null) { Destroy(speechTailLightTex); speechTailLightTex = null; }
            if (speechTailDarkTex != null) { Destroy(speechTailDarkTex); speechTailDarkTex = null; }
            sSpeechLight = null;
            sSpeechDark = null;
        }

        void DrawSpeechBubbles(float s)
        {
            if (speechBubbles.Count == 0 || cam == null || player == null) return;
            EnsureSpeechBubbleStyles();

            float now = Time.unscaledTime;
            expiredSpeechIds.Clear();
            foreach (var kv in speechBubbles)
            {
                if (now >= kv.Value.expiresAt) expiredSpeechIds.Add(kv.Key);
            }
            for (int i = 0; i < expiredSpeechIds.Count; i++)
                speechBubbles.Remove(expiredSpeechIds[i]);
            if (speechBubbles.Count == 0) return;

            bool isNight = MiraiAtmosphere.Current != null && MiraiAtmosphere.Current.CurrentMode == "night";
            var style = isNight ? sSpeechDark : sSpeechLight;
            var tailTex = isNight ? speechTailDarkTex : speechTailLightTex;
            Vector3 camPos = cam.transform.position;
            string myId = webSession != null && webSession.authenticated && webSession.profile != null
                ? webSession.profile.userId
                : null;

            Color savedColor = GUI.color;
            foreach (var kv in speechBubbles)
            {
                string id = kv.Key;
                var bubble = kv.Value;

                Vector3 head;
                float verticalOffset;
                if (!string.IsNullOrEmpty(myId) && id == myId)
                {
                    head = player.transform.position + Vector3.up * 2.15f;
                    verticalOffset = 18f;
                }
                else if (plazaAvatars.TryGetValue(id, out var avatar) && avatar.model != null)
                {
                    head = avatar.model.transform.position + Vector3.up * 2.05f;
                    verticalOffset = 46f;
                }
                else
                {
                    continue;
                }

                float dist = Vector3.Distance(camPos, head);
                if (dist > SpeechMaxDistance || !ToGui(head, s, out var p)) continue;

                float age = now - bubble.startedAt;
                float remaining = bubble.expiresAt - now;
                float fadeIn = Mathf.Clamp01(age / SpeechFadeIn);
                float easeIn = 1f - (1f - fadeIn) * (1f - fadeIn) * (1f - fadeIn);
                float fadeOut = Mathf.Clamp01(remaining / SpeechFadeOut);
                float alpha = easeIn * fadeOut;
                if (alpha <= 0.01f) continue;

                float riseOffset = (1f - easeIn) * 10f;

                reusableSpeechContent.text = bubble.text;
                Vector2 single = style.CalcSize(reusableSpeechContent);
                float boxW = Mathf.Clamp(single.x + 4f, SpeechMinWidth, SpeechMaxWidth);
                float boxH = Mathf.Max(42f, style.CalcHeight(reusableSpeechContent, boxW));

                float tailW = 18f;
                float tailH = 10f;
                float bx = Mathf.Clamp(p.x - boxW * 0.5f, 16f, Mathf.Max(16f, W - 16f - boxW));
                float by = Mathf.Max(16f, p.y - verticalOffset - tailH - boxH + riseOffset);
                float tailX = Mathf.Clamp(p.x - tailW * 0.5f, bx + 14f, bx + boxW - 14f - tailW);

                GUI.color = new Color(1f, 1f, 1f, alpha);
                GUI.Box(new Rect(bx, by, boxW, boxH), reusableSpeechContent, style);
                if (tailTex != null)
                {
                    // Overlap 2px upward into the bubble border so the tail merges cleanly.
                    GUI.DrawTexture(new Rect(tailX, by + boxH - 2f, tailW, tailH), tailTex);
                }
            }
            GUI.color = savedColor;
        }

        static Texture2D BuildRoundedBubbleTexture(int size, float radius, float borderWidth, Color fill, Color border)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false)
            {
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp,
            };
            float half = (size - 1) * 0.5f;
            float innerHalf = half - radius;
            var pixels = new Color[size * size];

            for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
            {
                float dx = Mathf.Max(Mathf.Abs(x - half) - innerHalf, 0f);
                float dy = Mathf.Max(Mathf.Abs(y - half) - innerHalf, 0f);
                float dist = Mathf.Sqrt(dx * dx + dy * dy) - radius;

                float outerAlpha = Mathf.Clamp01(0.5f - dist);
                float innerMix = Mathf.Clamp01(0.5f - (dist + borderWidth));
                Color c = Color.Lerp(border, fill, innerMix);
                c.a *= outerAlpha;
                pixels[y * size + x] = c;
            }

            tex.SetPixels(pixels);
            tex.Apply(false, true);
            return tex;
        }

        static Texture2D BuildSpeechTailTexture(int width, int height, Color fill, Color border)
        {
            var tex = new Texture2D(width, height, TextureFormat.RGBA32, false)
            {
                filterMode = FilterMode.Bilinear,
                wrapMode = TextureWrapMode.Clamp,
            };
            var pixels = new Color[width * height];
            float cx = (width - 1) * 0.5f;

            // Unity Texture2D y=0 is bottom (tip of tail), y=height-1 is top (attached to bubble).
            for (int y = 0; y < height; y++)
            {
                float t = (float)y / Mathf.Max(1, height - 1);
                float halfSpan = t * (cx - 1f);
                for (int x = 0; x < width; x++)
                {
                    float distFromCenter = Mathf.Abs(x - cx);
                    float edgeDist = distFromCenter - halfSpan;
                    float outerAlpha = Mathf.Clamp01(0.6f - edgeDist);
                    float innerMix = y >= height - 2 ? 1f : Mathf.Clamp01(-1.4f - edgeDist);
                    Color c = Color.Lerp(border, fill, innerMix);
                    c.a *= outerAlpha;
                    pixels[y * width + x] = c;
                }
            }

            tex.SetPixels(pixels);
            tex.Apply(false, true);
            return tex;
        }
    }
}
