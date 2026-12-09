using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace FutureCity.EditorTools
{
    public static class FutureCityWebBuild
    {
        [MenuItem("Tools/Future City/Apply October 2026 Anime Update")]
        public static void ApplyAnimeUpdate()
        {
            if (!Application.isBatchMode && !UnityEditor.SceneManagement.EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;
            const string scenePath = "Assets/FutureCity/Scenes/FutureCity.unity";
            if (!File.Exists(scenePath)) FutureCityMenu.CreateScene();
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenScene(scenePath);
            FutureCityBootstrap bootstrap = null;
            foreach (var root in scene.GetRootGameObjects())
            {
                bootstrap = root.GetComponentInChildren<FutureCityBootstrap>(true);
                if (bootstrap != null) break;
            }
            if (bootstrap == null) throw new Exception("FutureCity scene has no bootstrap.");
            // The world is generated at runtime. Preserve authored objects, settings and GUIDs.
            bootstrap.animeStyle = true;
            EditorUtility.SetDirty(bootstrap);
            UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(scene);
            UnityEditor.SceneManagement.EditorSceneManager.SaveScene(scene);
            AssetDatabase.SaveAssets();
            Debug.Log("FutureCity anime update applied to the existing scene.");
        }

        // Explicitly regenerate the scenery after importing a new world version.
        [MenuItem("Tools/Future City/Recreate Scene and Build Web for melife")]
        public static void RebuildWorld()
        {
            FutureCityMenu.CreateScene();
            Build();
        }

        [MenuItem("Tools/Future City/Build Web for melife")]
        public static void Build()
        {
            // Keep the edited scene and asset GUIDs stable when rebuilding the website.
            const string scenePath = "Assets/FutureCity/Scenes/FutureCity.unity";
            if (!File.Exists(scenePath))
                FutureCityMenu.CreateScene();
            FutureCityImport.FixAll();

            // Check whether FutureCity.unity uses animeStyle so we can exclude legacy photoreal assets from WebGL.
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string fullScenePath = Path.GetFullPath(Path.Combine(projectRoot, scenePath));
            byte[] originalSceneBytes = File.ReadAllBytes(fullScenePath);
            bool animeBuild = true;
            bool sceneModified = false;
            try
            {
                var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenScene(scenePath);
                foreach (var root in scene.GetRootGameObjects())
                {
                    var bootstrap = root.GetComponentInChildren<FutureCityBootstrap>(true);
                    if (bootstrap == null) continue;
                    animeBuild = bootstrap.animeStyle;
                    if (animeBuild && (bootstrap.bakedSkybox != null || (bootstrap.bakedMaterials != null && bootstrap.bakedMaterials.Length > 0) || RenderSettings.skybox != null))
                    {
                        bootstrap.bakedSkybox = null;
                        bootstrap.bakedMaterials = null;
                        RenderSettings.skybox = null;
                        EditorUtility.SetDirty(bootstrap);
                        UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(scene);
                        UnityEditor.SceneManagement.EditorSceneManager.SaveScene(scene);
                        sceneModified = true;
                    }
                    break;
                }

                PlayerSettings.companyName = "melife";
                PlayerSettings.productName = "ミライフ";
                PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
                PlayerSettings.WebGL.template = "PROJECT:Melife";
                PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
                PlayerSettings.runInBackground = true;
                PlayerSettings.defaultWebScreenWidth = 1280;
                PlayerSettings.defaultWebScreenHeight = 720;
                var output = Environment.GetEnvironmentVariable("MELIFE_UNITY_BUILD_OUTPUT");
                if (string.IsNullOrEmpty(output))
                    output = Path.GetFullPath(Path.Combine(Application.dataPath, "../../../public/unity/FutureCity"));
                else output = Path.GetFullPath(output);
                Directory.CreateDirectory(output);
                bool clean = Environment.GetEnvironmentVariable("MELIFE_UNITY_CLEAN_BUILD") == "1";
                if(clean)Debug.Log("FutureCity Web build: rebuilding serialized player data without the incremental cache.");

                using (WebGLBuildOptimizer.ApplyWebGLCodeSettings(128))
                using (WebGLBuildOptimizer.TemporarilyExcludeFilePatterns(
                    ("Assets/FutureCity/Resources/FutureCityModels", "Chr*.bytes"),
                    ("Assets/FutureCity/Resources/FutureCityShaders", "MiraiToonLitOutline.shader")))
                using (animeBuild
                    ? WebGLBuildOptimizer.TemporarilyExcludeFolders(
                        "Assets/FutureCityPhotos/Resources",
                        "Assets/FutureCity/Resources/FutureCityTextures")
                    : WebGLBuildOptimizer.TemporarilyExcludeFolders())
                {
                    var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
                    {
                        scenes = new[] { scenePath },
                        locationPathName = output,
                        target = BuildTarget.WebGL,
                        options = clean ? BuildOptions.CleanBuildCache : BuildOptions.None
                    });
                    if (report.summary.result != BuildResult.Succeeded)
                        throw new Exception("FutureCity Web build failed: " + report.summary.result);
                    Debug.Log("FutureCity Web build succeeded: " + output);
                }
            }
            finally
            {
                if (sceneModified)
                {
                    File.WriteAllBytes(fullScenePath, originalSceneBytes);
                    AssetDatabase.ImportAsset(scenePath, ImportAssetOptions.ForceSynchronousImport);
                }
            }
        }
    }
}
