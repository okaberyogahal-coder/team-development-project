using System;
using UnityEngine;
using MiraifuAvatarPrototype;

namespace FutureCity
{
    /// <summary>Asset Store のモデルを、既存の移動処理から独立した見た目として使用する。</summary>
    public sealed class ImportedAvatar : MonoBehaviour
    {
        public const string ResourceFolder = "FutureCityAvatars/Characters";
        static readonly int SpeedId = Animator.StringToHash("Speed");
        static readonly int WalkRateId = Animator.StringToHash("WalkRate");
        static readonly int SittingId = Animator.StringToHash("Sitting");
        static GameObject[] cachedDefaultPrefabs;
        static AvatarWardrobeCatalog cachedDefaultWardrobe;
        GameObject[] variants;
        GameObject visual;
        Animator animator;
        int selected = -1;
        int visualVariant = -1;
        AvatarWardrobeCatalog wardrobe;
        AvatarAppearance appearance;
        string gender;
        GameObject[] defaultVariants;
        AvatarWardrobeCatalog defaultWardrobe;
        bool missingGenderModel;
        bool isNpc;
        float lastAnimSpeed = -1f;
        float lastAnimRate = -1f;
        bool lastAnimSitting;
        bool animInitialized;
        V3AvatarAdapter v3;
        public int AppearanceVersion { get; private set; }
        public bool HasV3 => v3 != null && v3.HasV3;
        public MiraifuWebAvatarReceiver.WebChoice V3Choice => v3 == null ? null : v3.AppliedChoice;
        public AvatarMotion V3Motion => v3 == null ? AvatarMotion.Idle : v3.Motion;
        public bool TryApplyV3(MiraifuWebAvatarReceiver.WebChoice choice,out string error)
        {
            if(v3==null)v3=gameObject.AddComponent<V3AvatarAdapter>();
            if(!v3.TryApply(choice,out error))return false;
            if(visual!=null)visual.SetActive(false);
            AppearanceVersion++;
            return true;
        }
        public void ClearV3(){if(v3!=null)v3.Clear();AppearanceVersion++;UpdateGenderVisibility();}

        public string Gender => gender;
        public bool MissingGenderModel => !HasV3 && missingGenderModel;

        public void SetGender(string value)
        {
            if(HasV3)return;
            value = value == "male" || value == "female" ? value : null;
            if (gender == value) return;
            if (defaultVariants == null) { defaultVariants = variants; defaultWardrobe = wardrobe; }
            var choice = Appearance;
            gender = value;
            var female = value == "female" ? Resources.LoadAll<GameObject>("FutureCityAvatars/FemaleCharacters") : null;
            var femaleWardrobe = value == "female" ? Resources.Load<AvatarWardrobeCatalog>("FutureCityAvatars/FemaleWardrobe") : null;
            missingGenderModel = value == "female" && (female == null || female.Length == 0 || femaleWardrobe == null);
            variants = value == "female" && !missingGenderModel ? female : defaultVariants;
            wardrobe = value == "female" && !missingGenderModel ? femaleWardrobe : defaultWardrobe;
            Array.Sort(variants, (a, b) => StringComparer.Ordinal.Compare(a.name, b.name));
            visualVariant = -1;
            SetVisual(0);
            if (choice != null) ApplyAppearance(choice);
            UpdateGenderVisibility();
        }

        void UpdateGenderVisibility()
        {
            // The installed animal suit is shared. A missing normal female model stays hidden.
            if (visual != null) visual.SetActive(!HasV3 && (!missingGenderModel || (appearance != null && appearance.costume == 1)));
        }

        public AvatarWardrobeCatalog Wardrobe => wardrobe;
        public AvatarAppearance Appearance => HasV3 || appearance == null ? null : appearance.Copy();
        public int SelectedVariant => selected;

        public int VariantCount => variants == null ? 0 : variants.Length;

        public static GameObject TryBuild(Transform parent, string name, float scale, int age, bool addCollider)
        {
            if (cachedDefaultPrefabs == null)
            {
                var loaded = Resources.LoadAll<GameObject>(ResourceFolder);
                if (loaded.Length == 0) return null;
                Array.Sort(loaded, (a, b) => StringComparer.Ordinal.Compare(a.name, b.name));
                cachedDefaultPrefabs = loaded;
            }
            var prefabs = cachedDefaultPrefabs;
            if (cachedDefaultWardrobe == null)
                cachedDefaultWardrobe = Resources.Load<AvatarWardrobeCatalog>(AvatarWardrobeCatalog.ResourcePath);
            var root = new GameObject(name);
            root.transform.SetParent(parent, false);
            root.transform.localScale = Vector3.one * scale;
            var imported = root.AddComponent<ImportedAvatar>();
            imported.isNpc = name != "PlayerAvatar" && name != "WardrobePreviewAvatar" && !name.StartsWith("PlazaAvatar_", StringComparison.Ordinal);
            imported.variants = prefabs;
            imported.wardrobe = cachedDefaultWardrobe;
            if (imported.wardrobe != null)
            {
                var choice = name == "PlayerAvatar"
                    ? AvatarWardrobePreferences.Load(imported.wardrobe)
                    : AvatarAppearance.ForNpc(imported.wardrobe, name);
                imported.ApplyAppearance(choice);
            }
            else
            {
                uint hash = 17;
                foreach (char ch in name) hash = unchecked(hash * 31 + ch);
                imported.SelectVariant((int)(hash % (uint)prefabs.Length));
            }
            if (addCollider)
            {
                var collider = root.AddComponent<CapsuleCollider>();
                collider.center = Vector3.up * 0.9f;
                collider.height = 1.8f;
                collider.radius = 0.3f;
            }
            root.AddComponent<PersonAnimator>().age = age;
            return root;
        }

        public void SelectVariant(int index)
        {
            if (VariantCount == 0) return;
            index = ((index % VariantCount) + VariantCount) % VariantCount;
            if (selected == index && visual != null) return;
            SetVisual(index);
            if (wardrobe != null)
            {
                var choice = AvatarAppearance.Preset(wardrobe, index);
                choice.baseVariant = index;
                ApplyAppearance(choice);
            }
            selected = index;
        }

        void SetVisual(int index)
        {
            if (visualVariant == index && visual != null) return;
            if (visual != null)
            {
                visual.SetActive(false);
                Remove(visual);
            }
            visualVariant = index;
            visual = Instantiate(variants[index], transform, false);
            visual.name = "Visual";
            SetLayer(visual.transform, gameObject.layer);
            // The world owns collisions and movement, never the asset's demo controller.
            foreach (var collider in visual.GetComponentsInChildren<Collider>(true))
            {
                collider.enabled = false;
                Remove(collider);
            }
            animator = visual.GetComponentInChildren<Animator>(true);
            animInitialized = false;
            if (animator != null)
            {
                animator.applyRootMotion = false;
                animator.cullingMode = isNpc ? AnimatorCullingMode.CullUpdateTransforms : AnimatorCullingMode.AlwaysAnimate;
            }
        }

        public void ApplyAppearance(AvatarAppearance choice)
        {
            if (wardrobe == null || choice == null) return;
            if (HasV3) ClearV3();
            appearance = choice.Copy();
            appearance.Normalize(wardrobe);
            appearance.baseVariant %= VariantCount;
            SetVisual(appearance.baseVariant);
            if (visual == null) return;
            var renderers = visual.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            for (int i = 0; i < wardrobe.SlotCount; i++)
            {
                var slot = wardrobe.slots[i];
                foreach (var renderer in renderers)
                {
                    if (!renderer.name.StartsWith(slot.rendererPrefix, StringComparison.Ordinal)) continue;
                    int index = appearance.parts[i] - (slot.optional ? 1 : 0);
                    renderer.enabled = index >= 0 && slot.meshes != null && index < slot.meshes.Length;
                    renderer.sharedMesh = renderer.enabled ? slot.meshes[index] : null;
                    if (renderer.enabled)
                    {
                        var bounds = renderer.sharedMesh.bounds;
                        renderer.localBounds = new Bounds(bounds.center, bounds.size + Vector3.one * 0.4f);
                        renderer.updateWhenOffscreen = false;
#if UNITY_WEBGL && !UNITY_EDITOR
                        if (isNpc)
                        {
                            bool mainShadow = renderer.name.StartsWith("Body", StringComparison.Ordinal)
                                || renderer.name.StartsWith("Outerwear", StringComparison.Ordinal)
                                || renderer.name.StartsWith("Pants", StringComparison.Ordinal);
                            renderer.shadowCastingMode = mainShadow ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off;
                        }
#endif
                        if (slot.colorable && wardrobe.ColorCount > 0)
                            renderer.sharedMaterial = wardrobe.colors[appearance.colors[i]];
                        else if (wardrobe.originalMaterial != null) renderer.sharedMaterial = wardrobe.originalMaterial;
                    }
                    break;
                }
            }
            if (appearance.costume > 0)
            {
                // Costume meshes replace clothes/accessories together, preserving skin and expression.
                foreach (var renderer in renderers)
                    if (!renderer.name.StartsWith("Body", StringComparison.Ordinal) && !renderer.name.StartsWith("Faces", StringComparison.Ordinal))
                        renderer.enabled = false;
                foreach (var piece in wardrobe.costumes[appearance.costume - 1].pieces)
                foreach (var renderer in renderers)
                {
                    if (!renderer.name.StartsWith(piece.rendererPrefix, StringComparison.Ordinal)) continue;
                    renderer.sharedMesh = piece.mesh;
                    var bounds = piece.mesh.bounds;
                    renderer.localBounds = new Bounds(bounds.center, bounds.size + Vector3.one * 0.4f);
                    renderer.updateWhenOffscreen = false;
                    renderer.sharedMaterial = wardrobe.originalMaterial;
                    renderer.enabled = true;
                    break;
                }
            }
            selected = -1;
            AppearanceVersion++;
            UpdateGenderVisibility();
        }

        public void UpdateMotion(float speed, bool sitting, bool jumping = false)
        {
            if (HasV3) { v3.SetMotion(speed, jumping, sitting); return; }
            if (animator == null || animator.runtimeAnimatorController == null) return;
            float animSpeed = sitting ? 0f : speed;
            float animRate = Mathf.Clamp(speed / 1.3f, 0.4f, 2f);
            if (!animInitialized || Mathf.Abs(animSpeed - lastAnimSpeed) > 0.02f)
            {
                animator.SetFloat(SpeedId, animSpeed);
                lastAnimSpeed = animSpeed;
            }
            if (!animInitialized || Mathf.Abs(animRate - lastAnimRate) > 0.03f)
            {
                animator.SetFloat(WalkRateId, animRate);
                lastAnimRate = animRate;
            }
            if (!animInitialized || sitting != lastAnimSitting)
            {
                animator.SetBool(SittingId, sitting);
                lastAnimSitting = sitting;
            }
            animInitialized = true;
        }

        static void SetLayer(Transform target, int layer)
        {
            target.gameObject.layer = layer;
            foreach (Transform child in target) SetLayer(child, layer);
        }

        static void Remove(UnityEngine.Object obj)
        {
            if (Application.isPlaying) Destroy(obj);
            else DestroyImmediate(obj);
        }
    }
}
