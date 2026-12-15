Shader "MiraiToon/GardenBreeze"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+1" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="UniversalForwardOnly" }
            Blend SrcAlpha OneMinusSrcAlpha
            Cull Off
            ZWrite Off

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_local _ _PETALS _CONTACT
            #include "MiraiToonURP.hlsl"

            struct InData
            {
                float3 pos : POSITION;
                float3 normal : NORMAL;
                float2 uv : TEXCOORD0;
                float2 seed : TEXCOORD1;
            };
            struct Varyings
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                half2 tint : TEXCOORD1;
            };

            Varyings Vert(InData v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.pos);
                float time = _Time.y;
                #if defined(_CONTACT)
                    o.uv = v.uv;
                    o.tint = 0;
                #elif defined(_PETALS)
                    float t = frac(v.seed.x + time * v.seed.y);
                    float a = v.seed.x * 36.0 + time * (1.3 + v.seed.y);
                    float2 q = v.uv * 2.0 - 1.0;
                    float size = abs(v.pos.y);
                    // Remove the card's original offset before billboarding it.
                    p -= TransformObjectToWorldDir(float3(q,0) * size, false);
                    p.y += .13 + 5.85 * (1.0 - t) + .12 * sin(a);
                    p.xz += _MT_Wind.xy * (_MT_Wind.z * 12.0 * t) + float2(sin(a*.68),cos(a*.53)) * .76;
                    float2 local = q * float2(.74, 1.16 + .31 * cos(2.0*a));
                    float2 turn = float2(cos(a), sin(a));
                    float2 offset = float2(dot(local, float2(turn.x, -turn.y)), dot(local, turn.yx));
                    p += mul((float3x3)UNITY_MATRIX_I_V, float3(offset * size,0));
                    float dist = distance(p, _WorldSpaceCameraPos);
                    o.tint = half2(v.seed.x, smoothstep(0,.12,t) * (1.0-smoothstep(.86,1,t))
                        * smoothstep(.75,2,dist) * (1.0 - smoothstep(23,44,dist)));
                    o.uv = q;
                #else
                    float3 n = TransformObjectToWorldNormal(v.normal);
                    float3 toEye = SafeNormalize(_WorldSpaceCameraPos - p);
                    o.tint = half2(1.0 - abs(dot(n, toEye)), p.x * .81 + p.z * .45);
                    o.uv = v.uv;
                #endif
                o.pos = TransformWorldToHClip(p);
                return o;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                #if defined(_CONTACT)
                    float wide = step(1.5, i.uv.x);
                    float2 xy = (i.uv - float2(2.0 * wide, 0.0)) * 2.0 - 1.0;
                    float edge = lerp(.02, .71, wide);
                    return half4(.055,.068,.12,.46 * (1.0 - smoothstep(edge,1.0,dot(xy,xy))));
                #elif defined(_PETALS)
                    float2 q = i.uv;
                    q.x *= 1.18 - .32 * q.y;
                    q.y += max(0.0, .27 - abs(q.x)) * .8;
                    half alpha = (1.0-smoothstep(.74,.99,dot(q,q))) * i.tint.y;
                    return half4(lerp(half3(1,.41,.6),half3(1,.88,.94),i.tint.x),alpha);
                #else
                    float t = i.uv.x;
                    if (i.uv.y > .5)
                    {
                        // Impact ripples bloom out from each stream's landing point.
                        float f = frac(t * 2.4 - _Time.y * 1.55 + .04*i.tint.y);
                        half foam = (1.0-smoothstep(.05,.27,abs(f-.5))) * (1.0-t);
                        return half4(.74,1,1,saturate(foam + .62*(1.0-smoothstep(0,.38,t))));
                    }
                    float flow = sin(t * 46.0 - _Time.y * 12.5 + i.tint.y);
                    half gleam = smoothstep(.63,1.0,flow);
                    half rim = saturate(.13 + .68*i.tint.x + gleam*.38);
                    return half4(lerp(half3(.07,.57,.76),half3(1,1,1),rim),.58+.32*rim);
                #endif
            }
            ENDHLSL
        }
    }
}
