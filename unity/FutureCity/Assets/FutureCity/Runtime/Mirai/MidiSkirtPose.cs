using System;
using UnityEngine;

/// <summary>
/// Attach to the root of the imported MidiSkirt instance in its standing pose.
/// This component drives the skirt's three blend shapes. It does not retarget
/// the skeleton. Use the same animated bones as the skirt's skin.
/// </summary>
[DisallowMultipleComponent]
[DefaultExecutionOrder(500)]
public sealed class MidiSkirtPose : MonoBehaviour
{
    [Tooltip("Optional. Defaults to the child renderer with Sit_Lap.")]
    public SkinnedMeshRenderer skirt;
    [Tooltip("Optional. Assign the animated skeleton root after rebinding the mesh.")]
    public Transform skeletonRoot;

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
                if (FindShape(r.sharedMesh, "Sit_Lap") >= 0) { skirt = r; break; }

        if (!skirt || (lap = FindShape(skirt.sharedMesh, "Sit_Lap")) < 0 ||
            (high = FindShape(skirt.sharedMesh, "Sit_High")) < 0 ||
            (knees = FindShape(skirt.sharedMesh, "Sit_Knees")) < 0)
        {
            Debug.LogWarning("MidiSkirtPose: check the skirt renderer and enable Import BlendShapes.", this);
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
            Debug.LogWarning("MidiSkirtPose: assign the unoptimized skeleton root with the original leg and toe bone names.", this);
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
        if (!ready || !skirt || !leftThigh || !rightThigh || !leftKnee || !rightKnee) return;
        float hip = 0.5f * (Flex(leftThigh, leftRest, leftAxis) + Flex(rightThigh, rightRest, rightAxis));
        float knee = 0.5f * (Flex(leftKnee, leftKneeRest, leftKneeAxis) + Flex(rightKnee, rightKneeRest, rightKneeAxis));
        skirt.SetBlendShapeWeight(lap, 100f * Mathf.Clamp01(hip / 1.2101f));
        skirt.SetBlendShapeWeight(high, 100f * Mathf.Clamp01((hip - 1.2101f) / 0.387232f));
        skirt.SetBlendShapeWeight(knees, 100f * Mathf.Clamp01(knee / 1.5f));
    }
}

