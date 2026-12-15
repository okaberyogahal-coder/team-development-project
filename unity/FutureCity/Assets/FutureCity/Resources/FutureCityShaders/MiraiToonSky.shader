// ミライフ：アニメ調の空（グラデーション＋太陽＋手描き風の積雲）。RenderSettings.skybox に使います。URP 専用。
// 雲のテクスチャは RG=雲の表面の向き、B=厚み、A=雲の量（リニアのデータ）。太陽の向きに合わせてその場で陰影をつけます。
Shader "MiraiToon/Sky"
{
    Properties
    {
        _CloudTex ("Clouds (RG normal, B thickness, A coverage)", 2D) = "black" {}
        _CloudRotation ("Cloud Rotation (0-1)", Float) = 0
        _CloudLit ("Cloud Lit", Color) = (1,0.99,0.97,1)
        _CloudShade ("Cloud Shade", Color) = (0.66,0.70,0.86,1)
        _CloudRim ("Cloud Rim", Color) = (1,0.96,0.88,1)
        _CloudOpacity ("Cloud Opacity", Range(0,1)) = 1
    }

    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" "RenderPipeline"="UniversalPipeline" }
        Cull Off
        ZWrite Off

        Pass
        {
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex SkyVert
            #pragma fragment SkyFrag

            #include "MiraiToonURP.hlsl"

            TEXTURE2D(_CloudTex);
            SAMPLER(sampler_CloudTex);

            CBUFFER_START(UnityPerMaterial)
                float4 _CloudTex_ST;
                float  _CloudRotation;
                half4  _CloudLit;
                half4  _CloudShade;
                half4  _CloudRim;
                half   _CloudOpacity;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 dir        : TEXCOORD0;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings SkyVert(Attributes input)
            {
                Varyings o = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                o.dir = input.positionOS.xyz;
                return o;
            }

            float MT_StarHash(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            float3 MT_NightStars(float3 dir, float starIntensity)
            {
                if (starIntensity <= 0.005 || dir.y <= 0.03) return float3(0.0, 0.0, 0.0);
                float lon = atan2(dir.x, dir.z) / 6.2831853 + 0.5;
                float lat = asin(saturate(dir.y)) / 1.5707963;
                float2 grid = float2(lon * 190.0, lat * 68.0);
                float2 cell = floor(grid);
                float2 f = frac(grid) - 0.5;
                float h = MT_StarHash(cell);
                if (h < 0.925) return float3(0.0, 0.0, 0.0);
                float2 offset = (float2(MT_StarHash(cell + 17.1), MT_StarHash(cell + 53.7)) - 0.5) * 0.55;
                float d = length(f - offset);
                float radius = lerp(0.11, 0.22, frac(h * 19.7));
                float core = smoothstep(radius, 0.0, d);
                float twinkle = 0.62 + 0.38 * sin(_Time.y * (1.8 + frac(h * 37.3) * 3.0) + h * 62.8);
                float horizonFade = smoothstep(0.03, 0.24, dir.y);
                float3 tint = lerp(float3(0.76, 0.88, 1.0), float3(1.0, 0.94, 0.78), frac(h * 11.3));
                return tint * (core * core * twinkle * horizonFade * starIntensity * 1.45);
            }

            half4 SkyFrag(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float3 dir = normalize(input.dir);
                MTAtmos atm = MT_GetAtmos();
                float3 col = MT_SkyGradient(dir, atm);
                col += MT_SunDisk(dir, atm, _MT_SunColor.rgb);
                float starIntensity = _MT_Fog2.y;
                float3 stars = MT_NightStars(dir, starIntensity);
                if (dir.y > -0.02)
                {
                    // Drift and warp the hand-painted atlas in direction space, including the seam.
                    float2 skyUV = dir.xz / max(.25, dir.y + .22);
                    float2 wind = _MT_Wind.xy * _Time.y * .006;
                    float billow = MT_ValueNoise2(skyUV * 6.0 + wind);
                    float lace = MT_ValueNoise2(skyUV * 23.0 + wind * 3.0);
                    float ripple = (billow - .5) * .015 + (lace - .5) * .006;
                    float lon = atan2(dir.x, dir.z) / 6.2831853 + 0.5 + _CloudRotation + _Time.y * .00032 + ripple * .4;
                    float lat = asin(saturate(dir.y)) / 1.5707963 + ripple;
                    float4 c = SAMPLE_TEXTURE2D_LOD(_CloudTex, sampler_CloudTex, float2(lon, lat), 0);
                    float3 T = normalize(cross(float3(0.0, 1.0, 0.0), dir) + float3(0.0001, 0.0, 0.0));
                    float3 B = cross(dir, T);
                    float2 nxy = c.rg * 2.0 - 1.0;
                    float nz = sqrt(max(0.0, 1.0 - dot(nxy, nxy)));
                    float3 n = normalize(T * nxy.x + B * nxy.y - dir * nz);
                    MTCloudShade cs = MT_CloudShade(n, dir, c.b, atm, _CloudLit.rgb, _CloudShade.rgb, _CloudRim.rgb, _MT_SunColor.rgb);
                    float a = c.a * smoothstep(.025, .27, dir.y) * _CloudOpacity;
                    float wisps = smoothstep(.60, .91, billow * .7 + lace * .3) * (1.0 - starIntensity * 0.65);
                    col += stars * (1.0 - saturate(a * 1.15));
                    col = lerp(col, atm.skyHorizon, wisps * .16);
                    col = lerp(col, cs.color * (.94 + .09 * billow), a * .83);
                }
                else
                {
                    col += stars;
                }
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
    FallBack Off
}
