using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEngine;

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

        public static IDisposable ApplyWebGLCodeSettings()
        {
            var prevCodeGen = PlayerSettings.GetIl2CppCodeGeneration(NamedBuildTarget.WebGL);
            var prevStrip = PlayerSettings.GetManagedStrippingLevel(NamedBuildTarget.WebGL);
            bool prevStripEngine = PlayerSettings.stripEngineCode;

            PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, Il2CppCodeGeneration.OptimizeSize);
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, ManagedStrippingLevel.Low);
            PlayerSettings.stripEngineCode = true;

            return new Scope(() =>
            {
                PlayerSettings.SetIl2CppCodeGeneration(NamedBuildTarget.WebGL, prevCodeGen);
                PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.WebGL, prevStrip);
                PlayerSettings.stripEngineCode = prevStripEngine;
            });
        }
    }
}
