using System;
using UnityEngine;

/// <summary>
/// Attach to the root of the imported MiniSkirt instance in its standing pose.
/// This component drives the skirt and lining blend shapes. It does not retarget
/// the skeleton. Use the same animated bones as the skirt's skin.
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(500)]
public sealed class MiniSkirtPose : MonoBehaviour
{
    [Tooltip("Optional. Defaults to the child renderer with Seated_Hem_Ease.")]
    public SkinnedMeshRenderer skirt;
    [Tooltip("Optional. Assign the animated skeleton root after rebinding the mesh.")]
    public Transform skeletonRoot;

    [Tooltip("Optional. Defaults to the short skirt lining.")]
    public SkinnedMeshRenderer lining;
    [Range(0f, 6f), Tooltip("Add length in centimetres. Zero is the exported mini length.")]
    public float extraLengthCm = 0f;
    [Range(0f, 1f), Tooltip("Strength of the pose-based hem drape.")]
    public float drapeStrength = 1f;

    int ease, lengthen, fit, liningLength;
    readonly int[] drape = new int[6];
    Transform leftThigh, rightThigh, leftKnee, rightKnee;
    Quaternion leftRest, rightRest, leftKneeRest, rightKneeRest;
    Vector3 leftAxis, rightAxis, leftKneeAxis, rightKneeAxis;
    int lap, high, knees;
    bool ready;

    static int FindShape(Mesh mesh, string label)
    {
        if (!mesh) return -1;
        for (int i = 0; i < mesh.blendShapeCount; ++i)
        {
            string name = mesh.GetBlendShapeName(i);
            if (name == label || name.EndsWith("." + label, StringComparison.Ordinal) ||
                name.EndsWith("::" + label, StringComparison.Ordinal)) return i;
        }
        return -1;
    }

    Transform FindBone(string label)
    {
        Transform root = skeletonRoot ? skeletonRoot : transform;
        foreach (Transform bone in root.GetComponentsInChildren<Transform>(true))
            if (bone.name == label || bone.name.EndsWith(":" + label, StringComparison.Ordinal))
                return bone;
        return null;
    }

    void Awake() { CalibrateStanding(); }

    [ContextMenu("Calibrate Standing")]
    public void CalibrateStanding()
    {
        ready = false;
        if (!skirt)
            foreach (var r in GetComponentsInChildren<SkinnedMeshRenderer>(true))
                if (FindShape(r.sharedMesh, "Seated_Hem_Ease") >= 0) { skirt = r; break; }

        if (!skirt || (lap = FindShape(skirt.sharedMesh, "Sit_Lap")) < 0 ||
            (high = FindShape(skirt.sharedMesh, "Sit_High")) < 0 ||
            (knees = FindShape(skirt.sharedMesh, "Sit_Knees")) < 0)
        {
            Debug.LogWarning("MiniSkirtPose: check the skirt renderer and enable Import BlendShapes.", this);
            return;
        }

        if (!lining)
            foreach (var r in GetComponentsInChildren<SkinnedMeshRenderer>(true))
                if (FindShape(r.sharedMesh, "Seated_Fit") >= 0) { lining = r; break; }

        ease = FindShape(skirt.sharedMesh, "Seated_Hem_Ease");
        lengthen = FindShape(skirt.sharedMesh, "Lengthen_6cm");
        fit = lining ? FindShape(lining.sharedMesh, "Seated_Fit") : -1;
        liningLength = lining ? FindShape(lining.sharedMesh, "Lengthen_Lining") : -1;
        for (int i = 0; i < drape.Length; ++i)
            drape[i] = FindShape(skirt.sharedMesh, "Drape_" + ((i + 1) * 15));
        if (ease < 0 || lengthen < 0 || fit < 0 || liningLength < 0 || Array.IndexOf(drape, -1) >= 0)
        {
            Debug.LogWarning("MiniSkirtPose: assign both MiniSkirt renderers and enable Import BlendShapes.", this);
            return;
        }

        leftThigh = FindBone("LeftUpLeg");
        rightThigh = FindBone("RightUpLeg");
        leftKnee = FindBone("LeftLeg");
        rightKnee = FindBone("RightLeg");
        Transform foot = FindBone("LeftFoot");
        Transform toe = FindBone("LeftToeBase");
        if (!leftThigh || !rightThigh || !leftKnee || !rightKnee || !foot || !toe)
        {
            Debug.LogWarning("MiniSkirtPose: assign the unoptimized skeleton root with the original leg and toe bone names.", this);
            return;
        }

        // Orient the bend axis using the toe so mirrored FBX axes work too.
        Vector3 axis = (rightThigh.position - leftThigh.position).normalized;
        Vector3 down = leftKnee.position - leftThigh.position;
        Vector3 forward = toe.position - foot.position;
        if (Vector3.Dot(axis, Vector3.Cross(down, forward)) < 0f) axis = -axis;
        leftRest = leftThigh.localRotation;
        rightRest = rightThigh.localRotation;
        leftKneeRest = leftKnee.localRotation;
        rightKneeRest = rightKnee.localRotation;
        leftAxis = leftThigh.InverseTransformDirection(axis);
        rightAxis = rightThigh.InverseTransformDirection(axis);
        leftKneeAxis = leftKnee.InverseTransformDirection(-axis);
        rightKneeAxis = rightKnee.InverseTransformDirection(-axis);
        ready = true;
    }

    static float Flex(Transform bone, Quaternion rest, Vector3 axis)
    {
        Quaternion q = Quaternion.Inverse(rest) * bone.localRotation;
        float component = q.x * axis.x + q.y * axis.y + q.z * axis.z;
        float deg = 2f * Mathf.Atan2(component, q.w) * Mathf.Rad2Deg;
        return Mathf.DeltaAngle(0f, deg) * Mathf.Deg2Rad;
    }

    void LateUpdate()
    {
        if (!ready || !lining || !skirt || !leftThigh || !rightThigh || !leftKnee || !rightKnee) return;
        float left = Flex(leftThigh, leftRest, leftAxis);
        float right = Flex(rightThigh, rightRest, rightAxis);
        float hip = 0.5f * (left + right);
        float bilateral = Mathf.Clamp(Mathf.Min(left, right), 0f, 0.5f * Mathf.PI);
        float knee = 0.5f * (Flex(leftKnee, leftKneeRest, leftKneeAxis) + Flex(rightKnee, rightKneeRest, rightKneeAxis));
        skirt.SetBlendShapeWeight(lap, 100f * Mathf.Clamp01(hip / 1.2101f));
        skirt.SetBlendShapeWeight(high, 100f * Mathf.Clamp01((hip - 1.2101f) / 0.387232f));
        skirt.SetBlendShapeWeight(knees, 100f * Mathf.Clamp01(knee / 1.5f));
        float extension = Mathf.Clamp01(extraLengthCm / 6f);
        float trim = Mathf.Clamp01(1f - 3f * extension);
        skirt.SetBlendShapeWeight(lengthen, 100f * extension);
        skirt.SetBlendShapeWeight(ease, 100f * trim * Mathf.Clamp01((bilateral - .48f) / .62f));
        lining.SetBlendShapeWeight(liningLength, 100f * (1f - trim));
        lining.SetBlendShapeWeight(fit, 100f * Mathf.Clamp01((bilateral - .9424778f) / .6283185f));

        // Cross-fade sampled drape shapes. The standing mesh already includes the hem lift.
        float sample = bilateral * Mathf.Rad2Deg / 15f;
        for (int i = 0; i < drape.Length; ++i)
        {
            float influence = Mathf.Clamp01(1f - Mathf.Abs(sample - (i + 1)));
            skirt.SetBlendShapeWeight(drape[i], 100f * influence * Mathf.Clamp01(drapeStrength));
        }
    }
}

