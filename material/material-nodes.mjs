// Node table for the material T3D emitter.
//
// The pin names and output shapes come from ue-material-api.mjs, which is generated straight
// out of an installed engine — see scripts/generate-ue-api.mjs and reference/ENCODING.md.
// Hand-written guesses were how this table carried ten wrong output shapes and a `mask`
// category on every maths node, so nothing derivable is written here by hand.
//
// What is left below is only what the engine headers cannot express:
//   VALUE_PINS  the inline literal fields (a Constant's number is not an FExpressionInput,
//               it is a pin the graph synthesises for the property)
//   TWEAKS      collapsed pins and node-level properties
//   ALIASES     short names to reach for: Lerp, Dot, Cross, MaterialOutput
import { UE_EXPRESSIONS } from "./ue-material-api.mjs";

const fixed = (sub, value) => ({ sub, value, fixed: true });

// A value-carrying node writes its number twice: once as an expression property and once as
// the pin's DefaultValue. Unreal reads the pin when pasting, so if the two disagree the node
// arrives with the wrong value — a constant of -1 pastes in as 0. `pinDefaults` derives the
// pin text from the properties so a spec only ever states the value once.
const num = (v) => {
  const n = Number(String(v).trim());
  if (!Number.isFinite(n)) return String(v);
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
};
// "(R=0.08,G=0.62,B=1.0,A=1.0)" -> "0.08,0.62,1" for the channels a node actually exposes.
const channels = (struct, count) => {
  const found = [...String(struct).matchAll(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)].map((m) => m[0]);
  return found.slice(0, count).map(num).join(",");
};

// Literal fields the Material Editor draws as a pin. They are not FExpressionInputs, so the
// generated table has no trace of them; they are always bNotConnectable.
const VALUE_PINS = {
  Constant: {
    pins: [["Value", fixed("red", "0.0")]],
    pinDefaults: (p) => ({ Value: num(p.R ?? 0) }),
  },
  Constant2Vector: {
    pins: [["X", fixed("red", "0.0")], ["Y", fixed("red", "0.0")]],
    pinDefaults: (p) => ({ X: num(p.R ?? 0), Y: num(p.G ?? 0) }),
  },
  Constant3Vector: {
    pins: [["Constant", fixed("rgb", "0.0,0.0,0.0")]],
    // The pin drops the struct wrapper for a 3-vector; the 4-vector keeps it.
    pinDefaults: (p) => ({ Constant: channels(p.Constant ?? "", 3) }),
  },
  Constant4Vector: {
    pins: [["Constant", fixed("rgba", "(R=0.000000,G=0.000000,B=0.000000,A=1.000000)")]],
    pinDefaults: (p) => ({ Constant: p.Constant }),
  },
  ScalarParameter: {
    pins: [["Default Value", fixed("red", "0.0")]],
    pinDefaults: (p) => ({ "Default Value": num(p.DefaultValue ?? 0) }),
  },
  VectorParameter: {
    pins: [["Default Value", fixed("rgba", "(R=0.000000,G=0.000000,B=0.000000,A=1.000000)")]],
    pinDefaults: (p) => ({ "Default Value": p.DefaultValue }),
  },
};

const TWEAKS = {
  TextureSample: {
    // The derivative inputs only appear in Derivative mip mode; leaving them on every node
    // would draw three pins the artist never wired.
    drop: ["MipValue", "CoordinatesDX", "CoordinatesDY"],
    rename: { AutomaticViewMipBiasValue: "Apply View MipBias" },
    append: [
      ["MipValueMode", { ...fixed("byte", "None (use computed mip level)"), advanced: true }],
      ["Sampler Source", { ...fixed("byte", "From texture asset"), advanced: true }],
      ["Sampler Type", { ...fixed("byte", "Color"), advanced: true }],
    ],
    pinOpts: { UVs: { sub: "byte", value: "0" } },
    node: { AdvancedPinDisplay: "Shown" },
    // A mip mode other than None shows the inputs it reads, under the names the editor gives them,
    // and the MipValueMode pin carries the mode: paste reads the pin, so a pin left at "None" would
    // undo the property. A mode missing here stops the emit instead of dropping its inputs.
    modes: {
      TMVM_MipLevel: {
        label: "MipLevel (absolute, 0 is full resolution)",
        pins: [["Level", { prop: "MipValue" }]],
      },
      TMVM_Derivative: {
        label: "Derivative (explicit derivative to compute mip level)",
        pins: [["DDX(UVs)", { prop: "CoordinatesDX" }], ["DDY(UVs)", { prop: "CoordinatesDY" }]],
      },
    },
  },
};

// Classes that build their pins at run time, so the generated table has none or the wrong ones.
// Read off an editor export: an input is [pin, property], every output is plain.
const RUNTIME_PINS = {
  RuntimeVirtualTextureSample: {
    in: [["UVs", "Coordinates"], ["World Position", "WorldPosition"]],
    out: ["BaseColor", "Specular", "Roughness", "Normal", "WorldHeight", "Mask", "Displacement", "Mask4"].map((n) => [n]),
  },
};
RUNTIME_PINS.RuntimeVirtualTextureSampleParameter = RUNTIME_PINS.RuntimeVirtualTextureSample;
// One pin per feature level after Default, built from the engine's feature level names; the value
// lives in Inputs(i), i the feature level number (removed levels keep their slot).
RUNTIME_PINS.FeatureLevelSwitch = {
  in: [["Default"], ...["ES2", "ES3_1", "SM4_REMOVED", "SM5", "SM6"].map((n, i) => [n, `Inputs(${i})`])],
  out: [["Output"]],
};

// Names worth typing, where Unreal's class name is not the one anybody uses.
const ALIASES = {
  Lerp: "LinearInterpolate",
  Dot: "DotProduct",
  Cross: "CrossProduct",
  Sine: "Sine",
  Cosine: "Cosine",
};

// A parameter variant declares no pins of its own -- it inherits them from the sample node it
// specialises -- and the generator only reads what a class declares, so these arrive empty.
// Without this they cannot take a UV or give back a channel.
const INHERITS_PINS = {
  TextureSampleParameter2D: "TextureSample",
  TextureSampleParameter2DArray: "TextureSample",
  TextureSampleParameterCube: "TextureSample",
  TextureSampleParameterVolume: "TextureSample",
  TextureSampleParameterSubUV: "TextureSample",
  ParticleSubUV: "TextureSample",
};

const build = () => {
  const nodes = {};
  for (const [short, rawApi] of Object.entries(UE_EXPRESSIONS)) {
    const base = INHERITS_PINS[short];
    const inherited = base && rawApi.in.length === 0
      ? { ...UE_EXPRESSIONS[base], ...rawApi, in: UE_EXPRESSIONS[base].in, out: UE_EXPRESSIONS[base].out }
      : rawApi;
    const api = RUNTIME_PINS[short] ? { ...inherited, ...RUNTIME_PINS[short] } : inherited;
    const tweak = TWEAKS[base ?? short] ?? {};
    const values = VALUE_PINS[short];

    const wired = api.in
      .filter(([label]) => !(tweak.drop ?? []).includes(label))
      .map(([label, prop]) => {
        const name = tweak.rename?.[label] ?? label;
        return [name, { prop: prop ?? label, ...(tweak.pinOpts?.[name] ?? {}) }];
      });

    nodes[short] = {
      expression: `MaterialExpression${short}`,
      in: [...(values?.pins ?? []), ...wired, ...(tweak.append ?? [])],
      // [pinName] is an unmasked output; [pinName, channel, bits] carries PinCategory="mask",
      // and the bits travel onto the wire as Mask/MaskR..A — which is what actually swizzles
      // the value. The channel name alone cannot do it: RGB has no name and reads as "".
      out: api.out.map(([name, sub, mask]) => (
        sub === undefined ? [name, "", { plain: true }] : [name, sub, mask ? { mask } : {}]
      )),
      ...(values?.pinDefaults ? { pinDefaults: values.pinDefaults } : {}),
      ...(tweak.node ? { node: tweak.node } : {}),
      ...(api.renames ? { pinNamesVary: true } : {}),
    };
    if (tweak.modes) {
      const fixedPins = nodes[short].in;
      const modeOf = (props) => {
        const mode = props?.MipValueMode;
        if (!mode || mode === "TMVM_None") return null;
        if (!tweak.modes[mode]) throw new Error(`${short}: MipValueMode ${mode} is not in the node table`);
        return tweak.modes[mode];
      };
      nodes[short].pins = (node) => {
        const mode = modeOf(node.props);
        if (!mode) return fixedPins;
        const at = fixedPins.findIndex(([name]) => name === "Apply View MipBias" || name === "MipValueMode");
        return [...fixedPins.slice(0, at), ...mode.pins, ...fixedPins.slice(at)];
      };
      nodes[short].pinDefaults = (props) => (modeOf(props) ? { MipValueMode: modeOf(props).label } : {});
    }
  }
  for (const [alias, target] of Object.entries(ALIASES)) {
    if (nodes[target] && alias !== target) nodes[alias] = nodes[target];
  }
  return nodes;
};

export const NODES = build();

// ---- the material output ----------------------------------------------------------
// Not an expression: MaterialGraphNode_Root is the node the whole graph terminates in, and
// the renderer titles it with the material's name. Including it makes a diagram say which
// output each branch actually drives. Unreal allows only one root per material, so it is
// dropped on paste rather than duplicated — the rest of the nodes come in fine.
NODES.MaterialOutput = {
  root: true,
  in: [
    ["Base Color", {}], ["Metallic", {}], ["Specular", {}], ["Roughness", {}],
    ["Anisotropy", {}], ["Emissive Color", {}], ["Opacity", {}], ["Opacity Mask", {}],
    ["Normal", {}], ["Tangent", {}], ["World Position Offset", {}],
    ["Subsurface Color", {}], ["Ambient Occlusion", {}], ["Refraction", {}],
    ["Pixel Depth Offset", {}],
    // Nanite displacement: drives anything only with displacement enabled on the material.
    ["Displacement", {}],
    // A Volume domain material titles Base Color "Albedo" and Subsurface Color "Extinction"; the
    // pasted pin must carry the label the target root shows.
    ["Albedo", {}], ["Extinction", {}],
    // Shown only up to the material's Num Customized UVs; the pin feeds that texture coordinate index.
    ...Array.from({ length: 8 }, (_, i) => [`Customized UV${i}`, {}]),
    // Only drives anything on a material with Use Material Attributes on; its other pins are then unused.
    ["Material Attributes", {}],
  ],
};
// A material whose domain is User Interface exposes a much smaller root: colour goes to
// Final Color rather than Emissive, and Opacity Mask only applies to a masked blend mode.
NODES.MaterialOutputUI = {
  root: true,
  in: [["Final Color", {}], ["Opacity", {}], ["Opacity Mask", {}]],
};

// ---- named reroutes -----------------------------------------------------------------
// The readability tool a big graph lives on: a Declaration names a value once, and a Usage
// picks it up anywhere with no wire drawn between them. The two halves find each other by
// Guid, which is why they need an overlay — the spec names the variable and both ends derive
// the same Guid from that name.
//
//   { id: "pulseDecl", type: "NamedRerouteDeclaration", name: "Pulse", in: { Input: "sine" } }
//   { id: "pulseA",    type: "NamedRerouteUsage",       of: "Pulse" }
//
// Pasting is safe in both directions. UMaterialExpressionNamedRerouteUsage::PostCopyNode looks
// for its declaration among the pasted expressions first and falls back to the material, and
// the Declaration only regenerates its Guid when one already exists in the target material —
// in which case it rewrites the pasted usages to match. Unlike FunctionInput, nothing is
// force-regenerated behind our back.
const named = (short, build) => {
  const generated = NODES[short];
  if (generated) NODES[short] = { ...generated, buildProps: build };
};

named("NamedRerouteDeclaration", (node, wiredOf, ctx) => {
  const source = wiredOf("Input");
  return [
    ...(source ? [`Input=(${source.ref})`] : []),
    `Name="${node.name}"`,
    `VariableGuid=${ctx.guid(`reroute/${node.name}`)}`,
    // The declaration's colour carries to every usage, which is what makes it a legend.
    ...(node.color ? [`NodeColor=${node.color}`] : []),
  ];
});

named("NamedRerouteUsage", (node, _wiredOf, ctx) => [
  `DeclarationGuid=${ctx.guid(`reroute/${node.of}`)}`,
  // Unreal captions a usage with its declaration's name, but the renderer would have to
  // resolve the Guid across the whole graph to do the same. Desc is the one field it can read
  // locally, so the variable name travels on the node itself.
  `Desc="${node.of}"`,
]);

// ---- calling a material function -----------------------------------------------------
// Not generated, because its shape comes from the asset it points at rather than from its own
// class: the pins are that function's inputs and outputs, and each wire survives only while
// `FunctionInputs(i).ExpressionInputId` matches the Id of the FunctionInput expression inside
// the asset. UpdateFromFunctionResource matches on the Guid alone — FindInputById, with no
// fall back to the name — and UMaterialExpressionFunctionInput::PostEditImport regenerates
// that Id whenever a function body is pasted. The Ids therefore cannot be agreed in advance:
// build the function first, then read them back off the built asset.
//
//   { id: "space", type: "MaterialFunctionCall",
//     function: "/Game/UI/MaterialFunctions/MF_UI_RectSpace",
//     inputs: [["UV", "8C1D…"], ["Offset", "A430…"]],
//     outputs: [["Centre", "77B2…"], ["Half", "0F19…"]],
//     in: { UV: "uv", Offset: "offset" } }
//
// An entry may be a bare name while its Id is still unknown. The node then pastes with the
// right pins and no connection on that input — a visible gap rather than a silent mis-wire.
const pairs = (list) => (list ?? []).map((e) => (Array.isArray(e) ? e : [e, null]));

NODES.MaterialFunctionCall = {
  expression: "MaterialExpressionMaterialFunctionCall",
  pins: (node) => pairs(node.inputs).map(([name]) => [name, {}]),
  outs: (node) => {
    const declared = pairs(node.outputs);
    return declared.length
      ? declared.map(([name]) => [name, "", { plain: true }])
      : [["Output", "", { plain: true }]];
  },
  in: [],
  out: [["Output", "", { plain: true }]],
  buildProps: (node, wiredOf) => {
    const asset = node.function ?? "";
    const leaf = asset.split("/").pop();
    return [
      `MaterialFunction=/Script/Engine.MaterialFunction'"${asset}.${leaf}"'`,
      ...pairs(node.inputs).map(([name, id], i) => {
        const source = wiredOf(name);
        const fields = [
          ...(id ? [`ExpressionInputId=${id}`] : []),
          `Input=(${source ? `${source.ref},` : ""}InputName="${name}")`,
        ];
        return `FunctionInputs(${i})=(${fields.join(",")})`;
      }),
      ...pairs(node.outputs).map(([name, id], i) =>
        `FunctionOutputs(${i})=(${id ? `ExpressionOutputId=${id},` : ""}Output=(OutputName="${name}"))`),
      ...pairs(node.outputs).map(([name], i) => `Outputs(${i})=(OutputName="${name}")`),
    ];
  },
};

// ---- inline HLSL --------------------------------------------------------------------
// The one expression whose pins are not fixed by its class, so the generated entry (a single
// pin called "Input") cannot describe it: a Custom node carries an *array* of named inputs.
// The spec declares them and the pin list follows. They also live in `Inputs(i)` rather than
// in one property each, which is why the wiring is built here instead of by the default pass.
//
//   { id: "sdf", type: "Custom", desc: "RectSDF", outputType: "CMOT_Float4",
//     inputs: ["UV", "Radius"], code: "return 0;", in: { UV: "uv", Radius: "radius" } }
//
// Each name is the HLSL parameter the code sees, so it must be a valid identifier, and the
// declared order is the pin order. `desc` is the caption Unreal draws on the node; the
// renderer still titles it "Custom".
NODES.Custom = {
  expression: "MaterialExpressionCustom",
  pins: (node) => (node.inputs ?? []).map((name) => [name, {}]),
  in: [],
  out: [["Output", "", { plain: true }]],
  buildProps: (node, wiredOf) => [
    `Code="${t3dString(node.code ?? "return 0;")}"`,
    `OutputType=${node.outputType ?? "CMOT_Float1"}`,
    `Description="${node.desc ?? "Custom"}"`,
    ...(node.inputs ?? []).map((name, i) => {
      const source = wiredOf(name);
      return source
        ? `Inputs(${i})=(InputName="${name}",Input=(${source.ref}))`
        : `Inputs(${i})=(InputName="${name}")`;
    }),
  ],
};

// ---- Convert ------------------------------------------------------------------------
// Convert keeps both ends in arrays, so the generated entry has no pins at all. Its inputs are
// `ConvertInputs`, which the editor rebuilds from the graph pins on paste, so a wire written only
// into the property is dropped. Its outputs are `Outputs`, which the expression rebuilds from
// `ConvertOutputs.Num()` whenever anything asks for them, so a consumer can reach exactly as many
// outputs as ConvertOutputs has entries and an OutputIndex past that reads nothing. Neither side
// has pin names: the editor numbers them Input, Input2 … and Output, Output2 …, and since no
// RequiredInput meta reaches an input inside a struct array, every input is a required pin.
//
// `inputTypes` gives each input's Type (Scalar when left out, which is the struct default) and
// its length is the input count unless `inputCount` asks for more. `outputCount` is the length
// of ConvertOutputs. The output Types and ConvertMappings carry no wires and stay in `props`;
// ConvertOutputs is padded to `outputCount`, so props only state the entries that differ.
//
//   { id: "split", type: "Convert", inputTypes: ["Vector4"], outputCount: 4, in: { Input: "v" },
//     props: { "ConvertMappings(1)": "(InputComponentIndex=1,OutputIndex=1)", … } }
//
// and a consumer taps `split.Output2` … `split.Output4`.
const CONVERT_TYPES = new Set(["Scalar", "Vector2", "Vector3", "Vector4"]);
const numbered = (base, count) =>
  Array.from({ length: count }, (_, i) => (i === 0 ? base : `${base}${i + 1}`));

const convertInputs = (node) => {
  const types = node.inputTypes ?? [];
  const count = node.inputCount ?? Math.max(types.length, 1);
  if (types.length > count) {
    throw new Error(`Convert "${node.id}" lists ${types.length} inputTypes for inputCount ${count}`);
  }
  for (const type of types) {
    if (type && !CONVERT_TYPES.has(type)) {
      throw new Error(`Convert "${node.id}" has input type "${type}"; use ${[...CONVERT_TYPES].join(", ")}`);
    }
  }
  return numbered("Input", count);
};
const convertOutputs = (node) => numbered("Output", node.outputCount ?? 1);

NODES.Convert = {
  expression: "MaterialExpressionConvert",
  pins: (node) => convertInputs(node).map((name) => [name, { required: true, unnamed: true }]),
  outs: (node) => convertOutputs(node).map((name) => [name, "", { plain: true }]),
  in: [],
  out: [["Output", "", { plain: true }]],
  buildProps: (node, wiredOf) => {
    const inputs = convertInputs(node).map((name, i) => {
      const source = wiredOf(name);
      const type = node.inputTypes?.[i];
      const fields = [
        ...(source ? [`ExpressionInput=(${source.ref})`] : []),
        ...(type ? [`Type=${type}`] : []),
      ];
      return `ConvertInputs(${i})=(${fields.join(",")})`;
    });
    const last = convertOutputs(node).length - 1;
    const stated = Object.keys(node.props ?? {})
      .map((key) => key.match(/^ConvertOutputs\((\d+)\)$/)?.[1])
      .filter((index) => index !== undefined)
      .map(Number);
    if (stated.some((index) => index > last)) {
      throw new Error(`Convert "${node.id}" states ConvertOutputs past outputCount ${last + 1}`);
    }
    return [
      ...inputs,
      ...(stated.includes(last) ? [] : [`ConvertOutputs(${last})=()`]),
      // Rebuilt from ConvertOutputs on demand, but a real copy carries it, so this one does too.
      `Outputs(${last})=()`,
    ];
  },
};

// ---- Get / Set Material Attributes ---------------------------------------------------------
// Both take their pins from the attributes picked on the node, not from the class, so the
// generated entries have none. `attributes` is [[pinName, attributeGuid], ...] in pin order: the
// Guid is the engine's id for the material property (AttributeGetTypes / AttributeSetTypes), the
// name is the label the editor shows for it.
//
//   { id: "get", type: "GetMaterialAttributes", attributes: [["BaseColor", "69B8…"]], in: { Input: "ma" } }
//   { id: "set", type: "SetMaterialAttributes", attributes: [["Base Color", "69B8…"]],
//     in: { MaterialAttributes: "ma", "Base Color": "tint" } }
//
// Get's first output, MaterialAttributes, passes its input through; a consumer taps the others by
// name (`get.BaseColor`). Its input is the unnamed required pin the editor draws. Set's first input
// is the attributes it starts from, and each attribute input lives in `Inputs(i + 1)` beside it.
const plainOut = (name) => [name, "", { plain: true }];
const attributesOf = (node) => node.attributes ?? [];

NODES.GetMaterialAttributes = {
  expression: "MaterialExpressionGetMaterialAttributes",
  in: [["Input", { required: true, unnamed: true }]],
  outs: (node) => [plainOut("MaterialAttributes"), ...attributesOf(node).map(([name]) => plainOut(name))],
  out: [plainOut("MaterialAttributes")],
  buildProps: (node, wiredOf) => {
    const source = wiredOf("Input");
    return [
      ...(source ? [`MaterialAttributes=(${source.ref})`] : []),
      ...attributesOf(node).map(([, id], i) => `AttributeGetTypes(${i})=${id}`),
      ...attributesOf(node).map(([name], i) => `Outputs(${i + 1})=(OutputName="${name}")`),
    ];
  },
};

NODES.SetMaterialAttributes = {
  expression: "MaterialExpressionSetMaterialAttributes",
  pins: (node) => [["MaterialAttributes", { required: true }],
    ...attributesOf(node).map(([name]) => [name, { required: true }])],
  in: [],
  out: [plainOut("Output")],
  buildProps: (node, wiredOf) => {
    const base = wiredOf("MaterialAttributes");
    return [
      `Inputs(0)=(${base ? base.ref : ""})`,
      ...attributesOf(node).map(([name], i) => {
        const source = wiredOf(name);
        return `Inputs(${i + 1})=(${source ? `${source.ref},` : ""}InputName="${name}")`;
      }),
      ...attributesOf(node).map(([, id], i) => `AttributeSetTypes(${i})=${id}`),
    ];
  },
};

// ---- Break Material Attributes -------------------------------------------------------------
// The header scrape finds no input: the node's one input is an FMaterialAttributesInput property,
// `MaterialAttributes`, which the editor draws as the required pin "Attr".
//
//   { id: "brk", type: "BreakMaterialAttributes", in: { Attr: "ma" } }   ... consumers read brk.Roughness
NODES.BreakMaterialAttributes = {
  ...NODES.BreakMaterialAttributes,
  in: [["Attr", { prop: "MaterialAttributes", required: true }]],
};

// Unreal's string export escapes the backslash first, then the quotes, then the line breaks —
// getting that order wrong turns a multi-line HLSL body into an unterminated property.
export function t3dString(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r\n|\r|\n/g, "\\r\\n");
}
