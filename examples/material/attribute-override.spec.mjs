// A base set of material attributes with one of them overridden, then read back apart for the
// output: MakeMaterialAttributes builds the base, SetMaterialAttributes replaces its base colour
// with a tint, and GetMaterialAttributes splits base colour and roughness out again.
//
// Get and Set take their pins from `attributes` — [pinName, attributeGuid] pairs. The Guid is the
// engine's id for the material property; the name is the label the editor shows on the pin, which
// is "BaseColor" on Get and "Base Color" on Set.
const BASE_COLOR = "69B8D33616ED4D499AA497292F050F7A";
const ROUGHNESS = "D1DD967C4CAD47D39E6346FB08ECF210";

export default {
  material: "M_AttributeOverride",
  title: "Attribute Override",
  summary:
    "SetMaterialAttributes replaces one attribute of a base set; GetMaterialAttributes reads "
    + "attributes back out by name for the material's own pins.",

  nodes: [
    { id: "grey", type: "Constant3Vector", props: { Constant: "(R=0.500000,G=0.500000,B=0.500000)" } },
    { id: "rough", type: "Constant", props: { R: "0.700000" } },
    { id: "base", type: "MakeMaterialAttributes", in: { BaseColor: "grey", Roughness: "rough" } },
    {
      id: "tint", type: "VectorParameter",
      props: { DefaultValue: "(R=0.200000,G=0.600000,B=1.000000,A=1.000000)", ParameterName: '"Tint"' },
    },
    {
      id: "override", type: "SetMaterialAttributes", attributes: [["Base Color", BASE_COLOR]],
      in: { MaterialAttributes: "base", "Base Color": "tint" },
    },
    {
      id: "read", type: "GetMaterialAttributes",
      attributes: [["BaseColor", BASE_COLOR], ["Roughness", ROUGHNESS]],
      in: { Input: "override" },
    },
    { id: "out", type: "MaterialOutput", in: { "Base Color": "read.BaseColor", Roughness: "read.Roughness" } },
  ],
};
