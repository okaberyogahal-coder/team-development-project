using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity
{
    /// <summary>
    /// アニメ調の「空気」をまとめて設定する（全 MiraiToon シェーダー共通の値を毎フレーム渡す）。
    ///  - 太陽の向き・色、空のグラデーション（天頂・中ほど・地平線）、太陽の方向の霞
    ///  - 環境光（上・横・下の 3 色）。影の側を青紫寄りの明るい色にする
    ///  - 空気遠近（高さで薄くなる霧）：遠くの街並みが空の色に溶け、奥行きが出る
    ///  - 風（草・葉・花のゆれ）と、プレイヤーの足もと（草が押し分けられる）
    /// 値はインスペクターで調整でき、プレイ中に変えるとすぐ反映される。
    /// </summary>
    [DefaultExecutionOrder(-50)]
    public class MiraiAtmosphere : MonoBehaviour
    {
        [Header("太陽")]
        public Light sun;
        [Tooltip("太陽の高さ（度）")] [Range(5f, 85f)] public float sunElevation = 41f;
        [Tooltip("太陽の方位（度、0=北 90=東 180=南）")] [Range(0f, 360f)] public float sunAzimuth = 124f;
        public Color sunColor = new Color(1f, 0.955f, 0.885f);
        [Range(0f, 4f)] public float sunIntensity = 1.32f;

        [Header("空の色")]
        public Color skyZenith = new Color(0.24f, 0.50f, 0.95f);
        public Color skyMid = new Color(0.38f, 0.73f, 0.98f);
        public Color skyHorizon = new Color(0.91f, 0.95f, 1.0f);
        public Color sunHaze = new Color(1.0f, 0.92f, 0.78f);

        [Header("環境光（影の側の明るさと色）")]
        public Color ambientSky = new Color(0.88f, 0.91f, 1.0f);
        public Color ambientEquator = new Color(0.80f, 0.82f, 0.86f);
        public Color ambientGround = new Color(0.66f, 0.63f, 0.55f);
        [Range(0f, 2f)] public float ambientIntensity = 0.8f;

        [Header("空気遠近（霧）")]
        [Tooltip("霧の濃さ（1m あたり）")] public float fogDensity = 0.00084f;
        [Tooltip("高いところほど霧が薄くなる割合")] public float fogHeightFalloff = 0.004f;
        public float fogBaseHeight = 0f;
        [Tooltip("この距離までは霧をかけない（広場をくっきり）")] public float fogStart = 30f;
        [Range(0f, 1f)] public float fogMax = 0.92f;

        [Header("風")]
        public Vector2 windDirection = new Vector2(0.85f, 0.35f);
        [Range(0f, 1f)] public float windStrength = 0.22f;
        [Range(0f, 2f)] public float windSpeed = 0.35f;

        [Header("草を押し分ける")]
        public Transform player;
        public float pushRadius = 0.65f;

        static readonly int SunDirId = Shader.PropertyToID("_MT_SunDir");
        static readonly int AmbSkyId = Shader.PropertyToID("_MT_AmbSky");
        static readonly int AmbEqId = Shader.PropertyToID("_MT_AmbEquator");
        static readonly int AmbGroundId = Shader.PropertyToID("_MT_AmbGround");
        static readonly int ZenithId = Shader.PropertyToID("_MT_SkyZenith");
        static readonly int MidId = Shader.PropertyToID("_MT_SkyMid");
        static readonly int HorizonId = Shader.PropertyToID("_MT_SkyHorizon");
        static readonly int HazeId = Shader.PropertyToID("_MT_SunHaze");
        static readonly int FogId = Shader.PropertyToID("_MT_Fog");
        static readonly int Fog2Id = Shader.PropertyToID("_MT_Fog2");
        static readonly int WindId = Shader.PropertyToID("_MT_Wind");
        static readonly int PlayerId = Shader.PropertyToID("_MT_Player");
        static readonly int SunColorId = Shader.PropertyToID("_MT_SunColor");
        static readonly int CloudLitId = Shader.PropertyToID("_CloudLit");
        static readonly int CloudShadeId = Shader.PropertyToID("_CloudShade");
        static readonly int CloudRimId = Shader.PropertyToID("_CloudRim");
        static readonly int CloudOpacityId = Shader.PropertyToID("_CloudOpacity");
        static readonly int EmissionColorId = Shader.PropertyToID("_EmissionColor");

        public static MiraiAtmosphere Current { get; private set; }

        struct SkyPreset
        {
            public float sunElevation, sunAzimuth, sunIntensity, ambientIntensity;
            public Color sunColor, skyZenith, skyMid, skyHorizon, sunHaze;
            public Color ambientSky, ambientEquator, ambientGround;
            public Color cloudLit, cloudShade, cloudRim;
            public float cloudOpacity, starIntensity, lampGlow;
        }

        static readonly SkyPreset MorningPreset = new SkyPreset
        {
            sunElevation = 18f, sunAzimuth = 92f, sunIntensity = 1.55f, ambientIntensity = 0.84f,
            sunColor = new Color(1.0f, 0.88f, 0.74f),
            skyZenith = new Color(0.32f, 0.62f, 0.96f),
            skyMid = new Color(0.64f, 0.82f, 0.99f),
            skyHorizon = new Color(1.0f, 0.86f, 0.78f),
            sunHaze = new Color(1.0f, 0.80f, 0.66f),
            ambientSky = new Color(0.86f, 0.88f, 1.0f),
            ambientEquator = new Color(0.95f, 0.86f, 0.85f),
            ambientGround = new Color(0.72f, 0.66f, 0.60f),
            cloudLit = new Color(1.0f, 0.95f, 0.90f),
            cloudShade = new Color(0.76f, 0.72f, 0.86f),
            cloudRim = new Color(1.0f, 0.88f, 0.76f),
            cloudOpacity = 0.96f, starIntensity = 0f, lampGlow = 0.14f,
        };

        static readonly SkyPreset DayPreset = new SkyPreset
        {
            sunElevation = 41f, sunAzimuth = 124f, sunIntensity = 1.32f, ambientIntensity = 0.80f,
            sunColor = new Color(1f, 0.955f, 0.885f),
            skyZenith = new Color(0.24f, 0.50f, 0.95f),
            skyMid = new Color(0.38f, 0.73f, 0.98f),
            skyHorizon = new Color(0.91f, 0.95f, 1.0f),
            sunHaze = new Color(1.0f, 0.92f, 0.78f),
            ambientSky = new Color(0.88f, 0.91f, 1.0f),
            ambientEquator = new Color(0.80f, 0.82f, 0.86f),
            ambientGround = new Color(0.66f, 0.63f, 0.55f),
            cloudLit = new Color(1f, 0.99f, 0.97f),
            cloudShade = new Color(0.66f, 0.70f, 0.86f),
            cloudRim = new Color(1f, 0.96f, 0.88f),
            cloudOpacity = 1.0f, starIntensity = 0f, lampGlow = 0f,
        };

        static readonly SkyPreset SunsetPreset = new SkyPreset
        {
            sunElevation = 11f, sunAzimuth = 248f, sunIntensity = 1.68f, ambientIntensity = 0.80f,
            sunColor = new Color(1.0f, 0.58f, 0.32f),
            skyZenith = new Color(0.18f, 0.22f, 0.50f),
            skyMid = new Color(0.58f, 0.30f, 0.52f),
            skyHorizon = new Color(0.98f, 0.54f, 0.34f),
            sunHaze = new Color(1.0f, 0.74f, 0.42f),
            ambientSky = new Color(0.76f, 0.54f, 0.68f),
            ambientEquator = new Color(0.94f, 0.64f, 0.52f),
            ambientGround = new Color(0.58f, 0.42f, 0.38f),
            cloudLit = new Color(1.0f, 0.74f, 0.52f),
            cloudShade = new Color(0.44f, 0.28f, 0.46f),
            cloudRim = new Color(1.0f, 0.88f, 0.58f),
            cloudOpacity = 0.92f, starIntensity = 0.24f, lampGlow = 0.62f,
        };

        static readonly SkyPreset NightPreset = new SkyPreset
        {
            sunElevation = 34f, sunAzimuth = 215f, sunIntensity = 0.72f, ambientIntensity = 0.74f,
            sunColor = new Color(0.64f, 0.80f, 1.0f),
            skyZenith = new Color(0.03f, 0.07f, 0.20f),
            skyMid = new Color(0.07f, 0.14f, 0.36f),
            skyHorizon = new Color(0.14f, 0.25f, 0.50f),
            sunHaze = new Color(0.36f, 0.56f, 0.88f),
            ambientSky = new Color(0.34f, 0.50f, 0.84f),
            ambientEquator = new Color(0.28f, 0.40f, 0.66f),
            ambientGround = new Color(0.18f, 0.22f, 0.36f),
            cloudLit = new Color(0.36f, 0.50f, 0.76f),
            cloudShade = new Color(0.10f, 0.16f, 0.34f),
            cloudRim = new Color(0.68f, 0.84f, 1.0f),
            cloudOpacity = 0.46f, starIntensity = 1.0f, lampGlow = 1.0f,
        };

        Material skyMaterial;
        Material warmLampMat;
        Material orbGlowMat;
        Material coolLightMat;
        readonly System.Collections.Generic.List<Light> plazaLampLights = new System.Collections.Generic.List<Light>();
        SkyPreset curPreset = DayPreset;
        SkyPreset startPreset = DayPreset;
        SkyPreset targetPreset = DayPreset;
        float transitionElapsed = 1f;
        float transitionDuration = 1.35f;
        bool transitioning;
        float starIntensity;
        float lampGlow;
        string currentMode = "day";
        static string pendingInitialMode;

        public static void QueueInitialMode(string mode)
        {
            if (mode == "morning" || mode == "day" || mode == "sunset" || mode == "night")
                pendingInitialMode = mode;
        }

        static SkyPreset ResolvePreset(string mode)
        {
            switch (mode)
            {
                case "morning": return MorningPreset;
                case "sunset": return SunsetPreset;
                case "night": return NightPreset;
                default: return DayPreset;
            }
        }

        static SkyPreset LerpPreset(SkyPreset a, SkyPreset b, float t)
        {
            return new SkyPreset
            {
                sunElevation = Mathf.Lerp(a.sunElevation, b.sunElevation, t),
                sunAzimuth = Mathf.LerpAngle(a.sunAzimuth, b.sunAzimuth, t),
                sunIntensity = Mathf.Lerp(a.sunIntensity, b.sunIntensity, t),
                ambientIntensity = Mathf.Lerp(a.ambientIntensity, b.ambientIntensity, t),
                sunColor = Color.Lerp(a.sunColor, b.sunColor, t),
                skyZenith = Color.Lerp(a.skyZenith, b.skyZenith, t),
                skyMid = Color.Lerp(a.skyMid, b.skyMid, t),
                skyHorizon = Color.Lerp(a.skyHorizon, b.skyHorizon, t),
                sunHaze = Color.Lerp(a.sunHaze, b.sunHaze, t),
                ambientSky = Color.Lerp(a.ambientSky, b.ambientSky, t),
                ambientEquator = Color.Lerp(a.ambientEquator, b.ambientEquator, t),
                ambientGround = Color.Lerp(a.ambientGround, b.ambientGround, t),
                cloudLit = Color.Lerp(a.cloudLit, b.cloudLit, t),
                cloudShade = Color.Lerp(a.cloudShade, b.cloudShade, t),
                cloudRim = Color.Lerp(a.cloudRim, b.cloudRim, t),
                cloudOpacity = Mathf.Lerp(a.cloudOpacity, b.cloudOpacity, t),
                starIntensity = Mathf.Lerp(a.starIntensity, b.starIntensity, t),
                lampGlow = Mathf.Lerp(a.lampGlow, b.lampGlow, t),
            };
        }

        public void AttachPlazaLights(MiraiCampus campus, MaterialLibrary library)
        {
            if (library != null)
            {
                if (library.Skybox != null) skyMaterial = library.Skybox;
                warmLampMat = library.Get(Mat.WarmLight);
                orbGlowMat = library.Get(Mat.SunOrb);
                coolLightMat = library.Get(Mat.NeonCyan);
            }
            if (campus == null || plazaLampLights.Count > 0) return;

            var root = new GameObject("PlazaAtmosphereLights");
            root.transform.SetParent(transform, false);
            Vector3 center = campus.W(0f, 0f, MiraiCampus.DeckTop + MiraiPlaza.FloorLift);

            // Central fountain warm golden glow
            CreateLampLight(root.transform, "FountainGlow", center + Vector3.up * 3.8f, 18f, new Color(1f, 0.84f, 0.48f), 2.8f);

            // 4 evenly spaced streetlamp warm pools around the plaza ring
            for (int k = 0; k < 8; k += 2)
            {
                float ang = (22.5f + k * 45f) * Mathf.Deg2Rad;
                Vector3 dir = new Vector3(Mathf.Sin(ang), 0f, Mathf.Cos(ang));
                Vector3 pos = center + dir * 16.0f + Vector3.up * 4.2f;
                CreateLampLight(root.transform, "PlazaLamp_" + k, pos, 14f, new Color(1f, 0.78f, 0.44f), 3.1f);
            }
            ApplyPresetImmediate(curPreset);
        }

        void CreateLampLight(Transform parent, string lightName, Vector3 pos, float range, Color color, float maxIntensity)
        {
            var go = new GameObject(lightName);
            go.transform.SetParent(parent, false);
            go.transform.position = pos;
            var l = go.AddComponent<Light>();
            l.type = LightType.Point;
            l.range = range;
            l.color = color;
            l.intensity = 0f;
            l.shadows = LightShadows.None;
            l.enabled = false;
            // Store base max intensity in bounceIntensity (unused in real-time WebGL) for zero extra allocation.
            l.bounceIntensity = maxIntensity;
            plazaLampLights.Add(l);
        }

        void ApplyLampGlow(float glow)
        {
            if (warmLampMat != null)
            {
                float mult = Mathf.Lerp(2.0f, 4.6f, glow);
                warmLampMat.SetColor(EmissionColorId, new Color(1f, 0.84f, 0.56f) * mult);
            }
            if (orbGlowMat != null)
            {
                Color dayOrb = new Color(1.2f, 0.42f, 0.064f);
                Color nightOrb = new Color(1.0f, 0.78f, 0.34f) * 3.6f;
                orbGlowMat.SetColor(EmissionColorId, Color.Lerp(dayOrb, nightOrb, glow));
            }
            if (coolLightMat != null)
            {
                float mult = Mathf.Lerp(1.5f, 3.2f, glow);
                coolLightMat.SetColor(EmissionColorId, new Color(0.55f, 0.86f, 1f) * mult);
            }
            bool active = glow > 0.01f;
            for (int i = 0; i < plazaLampLights.Count; i++)
            {
                var l = plazaLampLights[i];
                if (l == null) continue;
                l.enabled = active;
                if (active) l.intensity = l.bounceIntensity * glow;
            }
        }

        void ApplyPresetImmediate(SkyPreset p)
        {
            curPreset = p;
            sunElevation = p.sunElevation;
            sunAzimuth = p.sunAzimuth;
            sunIntensity = p.sunIntensity;
            ambientIntensity = p.ambientIntensity;
            sunColor = p.sunColor;
            skyZenith = p.skyZenith;
            skyMid = p.skyMid;
            skyHorizon = p.skyHorizon;
            sunHaze = p.sunHaze;
            ambientSky = p.ambientSky;
            ambientEquator = p.ambientEquator;
            ambientGround = p.ambientGround;
            starIntensity = p.starIntensity;
            lampGlow = p.lampGlow;

            if (skyMaterial != null)
            {
                skyMaterial.SetColor(CloudLitId, p.cloudLit);
                skyMaterial.SetColor(CloudShadeId, p.cloudShade);
                skyMaterial.SetColor(CloudRimId, p.cloudRim);
                skyMaterial.SetFloat(CloudOpacityId, p.cloudOpacity);
            }
            ApplyLampGlow(lampGlow);
            ApplyLightingSettings(null);
        }

        public string CurrentMode => currentMode;

        public void SetTimeOfDay(string mode, bool instant = false)
        {
            if (mode != "morning" && mode != "day" && mode != "sunset" && mode != "night") return;
            if (mode == currentMode && !transitioning && !instant) return;
            currentMode = mode;
            targetPreset = ResolvePreset(mode);
            if (instant)
            {
                transitioning = false;
                transitionElapsed = transitionDuration;
                ApplyPresetImmediate(targetPreset);
                return;
            }
            startPreset = curPreset;
            transitionElapsed = 0f;
            transitionDuration = 1.35f;
            transitioning = true;
        }

        public Vector3 SunDirection
        {
            get
            {
                float el = sunElevation * Mathf.Deg2Rad, az = sunAzimuth * Mathf.Deg2Rad;
                // 方位 0=北(+Z) 90=東(+X)
                return new Vector3(Mathf.Sin(az) * Mathf.Cos(el), Mathf.Sin(el), Mathf.Cos(az) * Mathf.Cos(el)).normalized;
            }
        }

        /// <summary>太陽の光源・環境光・空をこの設定にそろえる（最初に1回と、値を変えたとき）</summary>
        public void ApplyLightingSettings(Material sky)
        {
            if (sun != null)
            {
                sun.transform.rotation = Quaternion.LookRotation(-SunDirection, Vector3.up);
                sun.color = sunColor;
                sun.intensity = sunIntensity;
                sun.shadows = LightShadows.Soft;
                sun.shadowStrength = .81f;
                sun.shadowBias = 0.05f;
                sun.shadowNormalBias = 0.4f;
                RenderSettings.sun = sun;
            }
            // MiraiToon 以外の材質（UI の 3D 表示など）にも同じ環境光を
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = ambientSky * ambientIntensity;
            RenderSettings.ambientEquatorColor = ambientEquator * ambientIntensity;
            RenderSettings.ambientGroundColor = ambientGround * ambientIntensity;
            RenderSettings.ambientIntensity = 1f;
            // 霧は MiraiToon が自分で計算する（Unity の霧と二重にしない）
            RenderSettings.fog = false;
            if (sky != null)
            {
                skyMaterial = sky;
                RenderSettings.skybox = sky;
            }
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
            PushGlobals();
        }

        Vector3 lastPushedPlayerPos = new Vector3(float.NaN, float.NaN, float.NaN);

        void OnEnable()
        {
            Current = this;
            if (!string.IsNullOrEmpty(pendingInitialMode))
            {
                string initial = pendingInitialMode;
                pendingInitialMode = null;
                SetTimeOfDay(initial, true);
            }
            else
            {
                PushGlobals();
            }
        }
        void OnDisable()
        {
            if (Current == this) Current = null;
        }
        void LateUpdate()
        {
            if (transitioning)
            {
                transitionElapsed += Time.unscaledDeltaTime;
                float u = Mathf.Clamp01(transitionElapsed / Mathf.Max(0.01f, transitionDuration));
                float smooth = u * u * (3f - 2f * u);
                ApplyPresetImmediate(LerpPreset(startPreset, targetPreset, smooth));
                if (u >= 1f) transitioning = false;
            }
#if UNITY_EDITOR
            PushGlobals();
#else
            Vector3 p = player != null ? player.position : new Vector3(0f, -1000f, 0f);
            if ((p - lastPushedPlayerPos).sqrMagnitude > 1e-6f)
            {
                lastPushedPlayerPos = p;
                Shader.SetGlobalVector(PlayerId, new Vector4(p.x, p.y, p.z, pushRadius));
            }
#endif
        }
#if UNITY_EDITOR
        void OnValidate() { if (isActiveAndEnabled) ApplyLightingSettings(null); }
#endif

        static Vector4 Lin(Color c, float k = 1f) { var l = c.linear; return new Vector4(l.r * k, l.g * k, l.b * k, 1f); }

        public void PushGlobals()
        {
            var d = SunDirection;
            Shader.SetGlobalVector(SunDirId, new Vector4(d.x, d.y, d.z, 1f));
            Shader.SetGlobalVector(AmbSkyId, Lin(ambientSky, ambientIntensity));
            Shader.SetGlobalVector(AmbEqId, Lin(ambientEquator, ambientIntensity));
            Shader.SetGlobalVector(AmbGroundId, Lin(ambientGround, ambientIntensity));
            Shader.SetGlobalVector(ZenithId, Lin(skyZenith));
            Shader.SetGlobalVector(MidId, Lin(skyMid));
            Shader.SetGlobalVector(HorizonId, Lin(skyHorizon));
            Shader.SetGlobalVector(HazeId, Lin(sunHaze));
            Shader.SetGlobalVector(FogId, new Vector4(fogDensity, fogHeightFalloff, fogBaseHeight, fogStart));
            Shader.SetGlobalVector(Fog2Id, new Vector4(fogMax, starIntensity, lampGlow, 0f));
            var wd = windDirection.sqrMagnitude > 1e-6f ? windDirection.normalized : Vector2.right;
            Shader.SetGlobalVector(WindId, new Vector4(wd.x, wd.y, windStrength, windSpeed));
            Vector3 p = player != null ? player.position : new Vector3(0f, -1000f, 0f);
            Shader.SetGlobalVector(PlayerId, new Vector4(p.x, p.y, p.z, pushRadius));
            Shader.SetGlobalVector(SunColorId, Lin(sunColor, sunIntensity));
        }

        /// <summary>
        /// 雲のテクスチャ（Resources/FutureCityAnime/MT_Clouds.bytes）。
        /// 形式 MTEX：幅・高さ・RGBA8（R,G=雲の表面の向き B=厚み A=雲の量）。色ではないのでリニアで読み込む。
        /// </summary>
        public static Texture2D LoadCloudTexture()
        {
            // 通常は PNG（取り込み設定でリニア・圧縮なし）。なければ MTEX（.bytes）
            var png = Resources.Load<Texture2D>(MiraiToonMaterials.TexFolder + "MT_Clouds");
            if (png != null)
            {
                png.wrapModeU = TextureWrapMode.Repeat;
                png.wrapModeV = TextureWrapMode.Clamp;
                return png;
            }
            var ta = Resources.Load<TextAsset>(MiraiToonMaterials.TexFolder + "MT_Clouds");
            if (ta == null) return null;
            var d = ta.bytes;
            if (d.Length < 12 || d[0] != (byte)'M' || d[1] != (byte)'T' || d[2] != (byte)'E' || d[3] != (byte)'X') return null;
            int w = System.BitConverter.ToInt32(d, 4), h = System.BitConverter.ToInt32(d, 8);
            if (w <= 0 || h <= 0 || d.Length < 12 + w * h * 4) return null;
            var tex = new Texture2D(w, h, TextureFormat.RGBA32, true, true) { name = "MT_Clouds", wrapModeU = TextureWrapMode.Repeat, wrapModeV = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
            var px = new Color32[w * h];
            for (int i = 0; i < px.Length; i++) px[i] = new Color32(d[12 + i * 4], d[13 + i * 4], d[14 + i * 4], d[15 + i * 4]);
            tex.SetPixels32(px);
            tex.Apply(true, true);
            return tex;
        }
    }
}
