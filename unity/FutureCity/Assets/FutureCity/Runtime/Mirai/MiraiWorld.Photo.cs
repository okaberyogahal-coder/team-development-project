using System;
using System.Collections;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Scripting;

namespace FutureCity
{
    public partial class MiraiWorld
    {
        [Serializable]
        sealed class PhotoModeDto
        {
            public bool active;
            public bool hideWorldLabels;
        }

        bool photoModeActive;
        bool photoHideWorldLabels = true;
        bool capturingPhoto;
        bool captureHideLabels = true;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void MelifePhotoCaptured(string base64Png);
#endif

        bool SuppressWorldLabelsForPhoto =>
            (photoModeActive && photoHideWorldLabels) || (capturingPhoto && captureHideLabels);

        bool SuppressAimForPhoto => photoModeActive || capturingPhoto;

        [Preserve]
        public void SetPhotoMode(string json)
        {
            if (string.IsNullOrEmpty(json))
            {
                photoModeActive = false;
                return;
            }
            try
            {
                var dto = JsonUtility.FromJson<PhotoModeDto>(json);
                photoModeActive = dto != null && dto.active;
                photoHideWorldLabels = dto == null || dto.hideWorldLabels;
            }
            catch (ArgumentException)
            {
                photoModeActive = false;
            }
        }

        [Preserve]
        public void CapturePhoto(string json)
        {
            if (capturingPhoto || creatingWebAvatar || previewingWebAvatar) return;
            bool hideLabels = photoHideWorldLabels;
            if (!string.IsNullOrEmpty(json))
            {
                try
                {
                    var dto = JsonUtility.FromJson<PhotoModeDto>(json);
                    if (dto != null) hideLabels = dto.hideWorldLabels;
                }
                catch (ArgumentException) { /* fallback to current photoHideWorldLabels */ }
            }
            StartCoroutine(CapturePhotoCoroutine(hideLabels));
        }

        IEnumerator CapturePhotoCoroutine(bool hideLabels)
        {
            capturingPhoto = true;
            captureHideLabels = hideLabels;
            // Wait two end-of-frames so OnGUI has rendered a clean frame without aim/labels.
            yield return new WaitForEndOfFrame();
            yield return new WaitForEndOfFrame();

            Texture2D tex = null;
            try
            {
                tex = ScreenCapture.CaptureScreenshotAsTexture();
                if (tex != null)
                {
                    byte[] png = tex.EncodeToPNG();
                    if (png != null && png.Length > 0)
                    {
#if UNITY_WEBGL && !UNITY_EDITOR
                        MelifePhotoCaptured(Convert.ToBase64String(png));
#endif
                    }
                }
            }
            finally
            {
                if (tex != null) Destroy(tex);
                capturingPhoto = false;
            }
        }
    }
}
