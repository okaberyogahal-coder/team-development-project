#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using Melife.AvatarV3;

namespace FutureCity.EditorTools
{
    // Editor-only. The menu writes new assets without changing the active scene,
    // any prefab, any wardrobe index or the original meshes and materials.
    public static class FutureCitySkirtBuilder
    {
        const string Source = "Assets/FutureCity/Editor/FutureCitySkirt";
        const string Library = "Assets/FutureCity/Resources/FutureCityAvatars/V3Library.asset";
        const string Title = "FutureCity | 裙子";
        sealed class Part
        {
            public int slot;
            public string assetName;
            public Vector3[] v, n;
            public Vector2[] uv;
            public string[] bones;
            public byte[] indices;
            public float[] weights;
            public int[][] faces;
            public Color[] colors;
            public List<Frame> frames = new List<Frame>();
        }
        sealed class Frame { public string name; public Vector3[] dv, dn; }
        sealed class Target
        {
            public string meshes, materials;
            public Material template;
            public Mesh reference;
            public Dictionary<string,int> map;
        }
        static void Check(bool valid, string message)
        {
            if (!valid) throw new InvalidDataException(message);
        }
        static Vector3[] Vectors(BinaryReader reader, int count)
        {
            var data = new Vector3[count];
            for(int i=0; i<count; ++i)
                data[i] = new Vector3(reader.ReadSingle(),reader.ReadSingle(),reader.ReadSingle());
            return data;
        }
        static float Gamma(float v)
        {
            return v <= 0.0031308f ? 12.92f*v : (float)(1.055*Math.Pow(v,1.0/2.4)-0.055);
        }
        static Part Read(int slot)
        {
            string path = Source + slot + ".bytes";
            var p = new Part { slot = slot };
            using(var r = new BinaryReader(File.OpenRead(path)))
            {
                Check(new string(r.ReadChars(4))=="FCM1" && r.ReadInt32()==slot, path);
                int count=r.ReadInt32(), sections=r.ReadInt32(), shapes=r.ReadInt32(), bones=r.ReadInt32();
                Check(count==(slot==0?11300:10718) && sections==(slot==0?2:4) &&
                    shapes==(slot==0?3:13) && bones==44, path);
                p.bones = new string[bones];
                for(int i=0;i<bones;i++) p.bones[i]=r.ReadString();
                p.v=Vectors(r,count);
                p.n=Vectors(r,count);
                p.uv=new Vector2[count];
                for(int i=0;i<count;i++) p.uv[i]=new Vector2(r.ReadSingle(),r.ReadSingle());
                p.indices=r.ReadBytes(4*count);
                p.weights=new float[4*count];
                for(int i=0;i<p.weights.Length;i++) p.weights[i]=r.ReadSingle();
                p.faces=new int[sections][];
                p.colors=new Color[sections];
                for(int i=0;i<sections;i++)
                {
                    p.colors[i]=new Color(Gamma(r.ReadSingle()),Gamma(r.ReadSingle()),Gamma(r.ReadSingle()),r.ReadSingle());
                    int n=r.ReadInt32();
                    Check(n>0 && n<=100000 && n%3==0,path);
                    p.faces[i]=new int[n];
                    for(int j=0;j<n;j++)
                    {
                        int index=r.ReadInt32();
                        Check(index>=0 && index<count,path);
                        p.faces[i][j]=index;
                    }
                }
                for(int i=0;i<shapes;i++)
                    p.frames.Add(new Frame{name=r.ReadString(),dv=Vectors(r,count),dn=Vectors(r,count)});
                Check(r.BaseStream.Position==r.BaseStream.Length,path);
            }
            return p;
        }

        static Mesh Build(Part p,Target t)
        {
            var map=p.bones.Select(n=>t.map[n]).ToArray();
            var weights=new BoneWeight[p.v.Length];
            for(int i=0; i<weights.Length; i++)
            {
                int j=i*4;
                weights[i]=new BoneWeight {
                    boneIndex0=map[p.indices[j]], boneIndex1=map[p.indices[j+1]],
                    boneIndex2=map[p.indices[j+2]], boneIndex3=map[p.indices[j+3]],
                    weight0=p.weights[j], weight1=p.weights[j+1],
                    weight2=p.weights[j+2], weight3=p.weights[j+3]
                };
            }
            var mesh=new Mesh { name=p.assetName, indexFormat=IndexFormat.UInt32,
                vertices=p.v, normals=p.n, uv=p.uv, bindposes=t.reference.bindposes,
                boneWeights=weights, subMeshCount=p.faces.Length };
            for(int i=0;i<p.faces.Length;i++) mesh.SetTriangles(p.faces[i],i,false);
            mesh.RecalculateBounds();
            mesh.RecalculateTangents();
            foreach(var f in p.frames) mesh.AddBlendShapeFrame(f.name,100f,f.dv,f.dn,null);
            var bounds=mesh.bounds;
            bounds.Encapsulate(new Vector3(0f,0.92f,0.53f));
            mesh.bounds=bounds;
            Check(mesh.blendShapeCount==p.frames.Count && mesh.bindposes.Length==44,mesh.name);
            return mesh;
        }

        static List<Target> FindTargets(Part[] parts)
        {
            var lib=AssetDatabase.LoadAssetAtPath<V3AvatarLibrary>(Library);
            Check(lib!=null && lib.models.Length==6,"找不到 FutureCity 的六個 V3 角色。");
            var list=new List<Target>();
            foreach(var model in lib.models)
            {
                var pants=model.parts.Single(p=>p.key=="pants");
                var renderer=model.prefab.transform.Find(pants.paths[0]).GetComponent<SkinnedMeshRenderer>();
                var t=new Target { template=pants.materials[0].values[0], reference=pants.meshes[0] };
                t.meshes=AssetDatabase.GetAssetPath(t.reference);
                t.materials=AssetDatabase.GetAssetPath(t.template);
                string prefix="Assets/MiraifuAvatarDraftCandidates/"+model.modelId+"/";
                Check(t.meshes.StartsWith(prefix,StringComparison.Ordinal) && t.meshes.EndsWith("/Meshes/pants_0.asset")
                    && t.materials.StartsWith(prefix,StringComparison.Ordinal) && t.materials.EndsWith("/Materials/pants_0_0.mat"),
                    "找不到原有的褲子或材質資料夾 "+model.modelId);
                t.meshes=t.meshes.Substring(0,t.meshes.LastIndexOf('/')+1);
                t.materials=t.materials.Substring(0,t.materials.LastIndexOf('/')+1);
                t.map=renderer.bones.Select((b,i)=>new {b.name,i}).ToDictionary(o=>o.name,o=>o.i);
                Check(t.reference.bindposes.Length==44 && t.map.Count==44 &&
                      parts.All(p=>p.bones.All(t.map.ContainsKey)), "骨架不相符 "+model.modelId);
                list.Add(t);
            }
            Check(list.Select(x=>x.meshes).Distinct().Count()==6,"角色資料夾重複。");
            return list;
        }
        static void Free(string path)
        {
            Check(!File.Exists(path) && !File.Exists(path+".meta") && string.IsNullOrEmpty(AssetDatabase.AssetPathToGUID(path)),
                "目的地已存在，為避免覆寫而停止。\n"+path);
        }
        [MenuItem("Tools/FutureCity/Build Skirts")]
        public static void Generate()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog(Title,"請先離開 Play Mode。","OK");
                return;
            }
            var created=new List<string>();
            try
            {
                var parts=new[]{ Read(0),Read(1) };
                var targets=FindTargets(parts);
                int choice=EditorUtility.DisplayDialogComplex(Title,
                    "請選擇長裙與短裙的檔名。六個角色都會使用同一套命名，材質名稱會跟著變更。",
                    "長裙、短裙","取消","skirt_0、skirt_1");
                if(choice!=0 && choice!=2) return;
                parts[0].assetName=choice==0 ? "長裙" : "skirt_0";
                parts[1].assetName=choice==0 ? "短裙" : "skirt_1";
                foreach(var t in targets)
                foreach(var p in parts)
                {
                    Free(t.meshes+p.assetName+".asset");
                    for(int i=0;i<p.colors.Length;++i) Free(t.materials+p.assetName+"_"+i+".mat");
                }
                if(!EditorUtility.DisplayDialog(Title,"會在六個角色現有的 Meshes 與 Materials 裡新增 12 個網格、36 個材質。保留現有檔案和換裝選單。","建立","取消")) return;
                foreach(var t in targets)
                foreach(var p in parts)
                {
                    string name=p.assetName;
                    var mesh=Build(p,t);
                    string dst=t.meshes+name+".asset";
                    Free(dst);
                    AssetDatabase.CreateAsset(mesh,dst);
                    Check(AssetDatabase.GetAssetPath(mesh)==dst,dst);
                    created.Add(dst);
                    for(int i=0;i<p.colors.Length;i++)
                    {
                        var mat=new Material(t.template){name=name+"_"+i};
                        foreach(string prop in new[]{"_BaseColor","_Color"})
                            if(mat.HasProperty(prop)) mat.SetColor(prop,p.colors[i]);
                        string path=t.materials+mat.name+".mat";
                        Free(path);
                        AssetDatabase.CreateAsset(mat,path);
                        Check(AssetDatabase.GetAssetPath(mat)==path,path);
                        created.Add(path);
                    }
                }
                foreach(string path in created)
                {
                    var obj=AssetDatabase.LoadMainAssetAtPath(path);
                    Check(obj!=null,path);
                    if(obj is Mesh mesh)
                    {
                        Check(mesh.bindposes.Length==44 && mesh.vertexCount>10000 && mesh.blendShapeCount==(mesh.name==parts[0].assetName?3:13),path);
                    }
                }
                var example=targets.First(t=>t.meshes.Contains("/middle-aged-woman/"));
                var selected=AssetDatabase.LoadAssetAtPath<Mesh>(example.meshes+parts[0].assetName+".asset");
                Selection.activeObject=selected;
                EditorGUIUtility.PingObject(selected);
                EditorUtility.DisplayDialog(Title,"已建立 12 個網格與 36 個材質。長裙和短裙已建立。換裝選單尚未變更。","OK");
            }
            catch(Exception e)
            {
                Debug.LogException(e);
                EditorUtility.DisplayDialog(Title,e.Message+"\n本次已建立的檔案數量 "+created.Count+"。詳情請查看 Console。","OK");
            }
        }
    }
}
#endif
