using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;
using UnityEngine.Rendering;

namespace FutureCity.EditorTools
{
    /// <summary>
    /// Temporarily isolates unused Resources folders and applies WebGL code-size settings
    /// during batch WebGL builds without altering Editor workflows or asset GUIDs.
    /// </summary>
    public static class WebGLBuildOptimizer
    {
        sealed class Scope : IDisposable
        {
            readonly Action onDispose;
            bool disposed;
            public Scope(Action onDispose) => this.onDispose = onDispose;
            public void Dispose()
            {
                if (disposed) return;
                disposed = true;
                onDispose();
            }
        }

        public static IDisposable TemporarilyExcludeFolders(params string[] assetRelativePaths)
        {
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string stagingRoot = Path.Combine(projectRoot, "Temp", "WebGLBuildExcluded_" + Guid.NewGuid().ToString("N"));
            var moved = new List<(string originalDir, string stagedDir, string originalMeta, string stagedMeta)>();
            try
            {
                foreach (string rel in assetRelativePaths)
                {
                    if (string.IsNullOrEmpty(rel)) continue;
                    string originalDir = Path.GetFullPath(Path.Combine(projectRoot, rel));
                    if (!Directory.Exists(originalDir)) continue;
                    string key = moved.Count.ToString();
                    string stagedDir = Path.Combine(stagingRoot, key);
                    Directory.CreateDirectory(stagingRoot);
                    Directory.Move(originalDir, stagedDir);

                    string originalMeta = originalDir + ".meta";
                    string stagedMeta = stagedDir + ".meta";
                    if (File.Exists(originalMeta)) File.Move(originalMeta, stagedMeta);
                    else { originalMeta = null; stagedMeta = null; }

                    moved.Add((originalDir, stagedDir, originalMeta, stagedMeta));
                    Debug.Log($"[WebGLBuildOptimizer] Temporarily excluded {rel} from WebGL build.");
                }
                if (moved.Count > 0) AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            }
            catch
            {
                Restore(moved, stagingRoot);
                throw;
            }
            return new Scope(() => Restore(moved, stagingRoot));
        }

        static void Restore(List<(string originalDir, string stagedDir, string originalMeta, string stagedMeta)> moved, string stagingRoot)
        {
            for (int i = moved.Count - 1; i >= 0; i--)
            {
                var item = moved[i];
                if (Directory.Exists(item.stagedDir))
                {
                    if (Directory.Exists(item.originalDir)) Directory.Delete(item.originalDir, true);
                    Directory.Move(item.stagedDir, item.originalDir);
                }
                if (item.stagedMeta != null && File.Exists(item.stagedMeta))
                {
                    if (File.Exists(item.originalMeta)) File.Delete(item.originalMeta);
                    File.Move(item.stagedMeta, item.originalMeta);
                }
            }
            if (Directory.Exists(stagingRoot))
            {
                try { Directory.Delete(stagingRoot, true); }
                catch { /* Temp cleanup best-effort */ }
            }
            if (moved.Count > 0) AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        }

        public static IDisposable TemporarilyExcludeFilePatterns(params (string dirRelativePath, string searchPattern)[] patterns)
        {
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string stagingRoot = Path.Combine(projectRoot, "Temp", "WebGLBuildExcludedFiles_" + Guid.NewGuid().ToString("N"));
            var moved = new List<(string originalFile, string stagedFile, string originalMeta, string stagedMeta)>();
            try
            {
                foreach (var (dirRel, searchPattern) in patterns)
                {
                    if (string.IsNullOrEmpty(dirRel) || string.IsNullOrEmpty(searchPattern)) continue;
                    string fullDir = Path.GetFullPath(Path.Combine(projectRoot, dirRel));
                    if (!Directory.Exists(fullDir)) continue;
                    foreach (string file in Directory.GetFiles(fullDir, searchPattern, SearchOption.TopDirectoryOnly))
                    {
                        if (file.EndsWith(".meta", StringComparison.OrdinalIgnoreCase)) continue;
                        Directory.CreateDirectory(stagingRoot);
                        string key = moved.Count.ToString() + "_" + Path.GetFileName(file);
                        string stagedFile = Path.Combine(stagingRoot, key);
                        File.Move(file, stagedFile);

                        string originalMeta = file + ".meta";
                        string stagedMeta = stagedFile + ".meta";
                        if (File.Exists(originalMeta)) File.Move(originalMeta, stagedMeta);
                        else { originalMeta = null; stagedMeta = null; }

                        moved.Add((file, stagedFile, originalMeta, stagedMeta));
                    }
                }
                if (moved.Count > 0)
                {
                    Debug.Log($"[WebGLBuildOptimizer] Temporarily excluded {moved.Count} unused files from WebGL build.");
                    AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
                }
            }
            catch
            {
                RestoreFiles(moved, stagingRoot);
                throw;
            }
            return new Scope(() => RestoreFiles(moved, stagingRoot));
        }

        static void RestoreFiles(List<(string originalFile, string stagedFile, string originalMeta, string stagedMeta)> moved, string stagingRoot)
        {
            for (int i = moved.Count - 1; i >= 0; i--)
            {
                var item = moved[i];
                if (File.Exists(item.stagedFile))
                {
                    if (File.Exists(item.originalFile)) File.Delete(item.originalFile);
                    File.Move(item.stagedFile, item.originalFile);
                }
                if (item.stagedMeta != null && File.Exists(item.stagedMeta))
                {
                    if (File.Exists(item.originalMeta)) File.Delete(item.originalMeta);
                    File.Move(item.stagedMeta, item.originalMeta);
                }
            }
            if (Directory.Exists(stagingRoot))
            {
                try { Directory.Delete(stagingRoot, true); }
                catch { /* Temp cleanup best-effort */ }
            }
            if (moved.Count > 0) AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        }

        public static IDisposable TemporarilyOverrideLinkXml(string xmlContent)
        {
            const string assetPath = "Assets/link.xml";
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string fullPath = Path.GetFullPath(Path.Combine(projectRoot, assetPath));
            bool existed = File.Exists(fullPath);
            byte[] originalBytes = existed ? File.ReadAllBytes(fullPath) : null;
            File.WriteAllText(fullPath, xmlContent, new System.Text.UTF8Encoding(false));
            AssetDatabase.ImportAsset(assetPath, ImportAssetOptions.ForceSynchronousImport);
            Debug.Log("[WebGLBuildOptimizer] Temporarily overrode Assets/link.xml for WebGL build.");

            return new Scope(() =>
            {
                if (existed && originalBytes != null) File.WriteAllBytes(fullPath, originalBytes);
                else if (File.Exists(fullPath)) File.Delete(fullPath);
                AssetDatabase.ImportAsset(assetPath, ImportAssetOptions.ForceSynchronousImport);
            });
        }

        public static IDisposable ApplyWebGLCodeSettings(int initialMemoryMb = 128, ManagedStrippingLevel strippingLevel = ManagedStrippingLevel.Medium)
        {
            var prevCodeGen = PlayerSettings.GetIl2CppCodeGeneration(NamedBuildTarget.WebGL);
            var prevStrip = PlayerSettings.GetManagedStrippingLevel(NamedBuildTarget.WebGL);
            bool prevStripEngine = PlayerSettings.stripEngineCode;
            bool prevStripMesh = PlayerSettings.stripUnusedMeshComponents;
            int prevInitialMemory = PlayerSettings.WebGL.initialMemorySize;
            var prevDefaultRp = GraphicsSettings.defaultRenderPipeline;

            PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, Il2CppCodeGeneration.OptimizeSize);
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, strippingLevel);
            PlayerSettings.stripEngineCode = true;
            PlayerSettings.stripUnusedMeshComponents = true;
            PlayerSettings.WebGL.initialMemorySize = initialMemoryMb;

            var mobileRp = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>("Assets/Settings/Mobile_RPAsset.asset");
            if (mobileRp != null && GraphicsSettings.defaultRenderPipeline != mobileRp)
            {
                GraphicsSettings.defaultRenderPipeline = mobileRp;
                Debug.Log("[WebGLBuildOptimizer] Temporarily switched defaultRenderPipeline to Mobile_RPAsset for WebGL build.");
            }

            return new Scope(() =>
            {
                PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, prevCodeGen);
                PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, prevStrip);
                PlayerSettings.stripEngineCode = prevStripEngine;
                PlayerSettings.stripUnusedMeshComponents = prevStripMesh;
                PlayerSettings.WebGL.initialMemorySize = prevInitialMemory;
                GraphicsSettings.defaultRenderPipeline = prevDefaultRp;
            });
        }
    }
}
