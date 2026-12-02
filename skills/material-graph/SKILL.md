---
name: material-graph
description: Draw an Unreal material/shader node setup as a real node graph on the web instead of describing it in terminal text. Use whenever explaining a material or shader node network of three or more connected nodes - Fresnel rims, dissolves, panners, UV tricks, masks, blends - or when the user asks to see a material graph, wants a node setup "as a picture", or asks how nodes are wired. Emits Material Editor T3D, so the same output pastes straight into Unreal with Ctrl+V. Not for single-node answers or pure parameter questions. For Niagara script graphs use niagara-graph instead. Also builds multi-section build-guide pages - prose, an emitter stack and several graphs on one page - when asked to write up or visualise how an effect is built.
---

# Material graph on the web

Terminal text is a poor medium for a node network: pin-by-pin prose is slow to read and
easy to get wrong. This skill turns a compact spec into **Material Editor T3D**, renders it
with blueprintue.com's own renderer, and publishes it as an artifact. The same T3D pastes
into Unreal with Ctrl+V, so the reader gets a picture *and* the real nodes.

## When to reach for it

Use it when describing a material/shader node setup of **three or more connected nodes**.
Skip it for a single node, a parameter value question, or a conceptual answer with no wiring.

**Niagara script graphs are the sibling skill, `niagara-graph`** — same pipeline, different
editor. Reach for that one for scratch pad, module and dynamic-input graphs.

## Workflow

1. Write a spec (see below) to a `.mjs` file — the scratchpad directory is the right home.
2. `node <plugin>/build.mjs <spec.mjs> [out.html]` — the plugin root is two levels up from
   this file. `build.mjs` picks the domain off the spec's `material` key.
3. Publish `out.html` with the Artifact tool and give the user the link.

The build fails loudly on an unknown node type, a wire to a node that does not exist, or a
pin name the node does not have — so a green build means the graph is structurally sound.

## Spec format

```js
export default {
  material: "M_HB_ShieldPulse",     // names the output node; also the T3D transient path
  title: "Shield Pulse",            // page heading  (optional, defaults to `material`)
  summary: "One line on what it does.",  // optional
  height: 400,                      // graph frame height, default 560 — drop it for a
                                    // flat, wide chain so the nodes are not scaled away
  nodes: [
    { id: "uv", type: "TextureCoordinate", props: { UTiling: "3.000000" } },

    { id: "speed", type: "ScalarParameter",
      props: { DefaultValue: "0.150000", ParameterName: '"PanSpeed"' } },

    { id: "pan", type: "Panner", in: { Coordinate: "uv", Speed: "speed" } },

    // "node.PinName" taps a specific output; bare "node" takes the first one.
    // "node.PinName:raw" leaves the output's mask off the wire: it reads the expression's whole value.
    { id: "mul", type: "Multiply", in: { A: "fresnel", B: "noise.R" } },

    { id: "out", type: "MaterialOutput", in: { "Emissive Color": "mul" } },
  ],
  comments: [{ text: "Panning noise", x: 0, y: 0, w: 800, h: 300 }],  // optional
};
```

- `in` maps **pin name → source**. Pin names are the ones in `material/material-nodes.mjs`.
- `props` are written verbatim into the expression object, so quote strings the way Unreal
  does: `ParameterName: '"PanSpeed"'`, floats as `"0.150000"`.
- State a value **once**, in `props`. The pin's inline `DefaultValue` is derived from it, so
  the two halves Unreal reads can never drift apart. `values` overrides a single pin's text
  and is rarely needed — reach for it only when a pin must show something other than the
  property, never to restate the same number.
- `note: "..."` puts a comment bubble above the node. **Give every parameter one**, saying what
  it does and what range it expects — a name carries neither, and the artist tuning an instance
  three months later has only the Details panel to go on. Say the range where one exists, the
  unit where the number is not obvious, and the switch it depends on where there is one:
  `note: "0~1. Only read when bBounceFromTime is off"`, `note: "Pixels. Negative pushes it outward"`. One
  line. It lands as `Desc` on the expression and `NodeComment` on the graph node, so the asset
  keeps it and the editor draws it. Non-ASCII is safe here: the renderer parses `NodeComment`
  without drawing it, so a note never takes the path that mangles a `Custom` body.
- Positions are optional. Without them the emitter lays the graph out by dependency depth
  and relaxes rows toward each node's neighbours. Set `x`/`y` on a node to pin it.
- `block: "Glow"` on a node puts it in a named block. Each block is laid out on its own, in the
  order the spec first mentions it, then packed across the page and wrapped — so a big graph
  reads left to right and then down, as stages rather than as one field of nodes. Each block
  **gets a comment box drawn round it automatically**, in a muted colour cycled from a built-in
  palette so one stage reads apart from the next; override with
  `blockColors: { Glow: "(R=..,G=..,B=..,A=0.300000)" }`. Nodes with no `block` share one
  unnamed band and get no box, so existing specs are unaffected. `comments` is still there for
  a box that is not a block, and takes explicit `x`/`y`/`w`/`h`.
- **No wire crosses a block boundary.** Blocks are packed and wrapped across the page, so two
  blocks that read as neighbours in the spec can land far apart in the drawing — one direct
  `in:` between them draws an edge over everything in between and undoes what the blocks are
  for. A value another block needs gets a `NamedRerouteDeclaration` where it is produced and a
  `NamedRerouteUsage` where it is consumed; a parameter can instead be placed a second time in
  the consuming block, since parameters are matched by name. Symptom: the page has tidy boxes
  and a few long wires sweeping past them. Worth asserting in a project's build script — the
  check is one pass comparing each node's `block` against the `block` of every node it reads.
- `layout: { laneColumns: 28 }` widens the page a graph wraps at (default 24 columns). Raise it
  for a wide monitor or a graph with many small blocks; the other knobs are `columnGap`,
  `rowGap`, `bandGap` and `bandColumns`.

## Available node types

**274 expressions, generated from the engine.** `material/ue-material-api.mjs` is produced by
`material/generate-ue-api.mjs` reading an installed Unreal, so every pin name, pin order and
output shape is the engine's own rather than a guess. Use the Unreal class name without the
`MaterialExpression` prefix — `Multiply`, `TextureSample`, `Fresnel`, `Panner`,
`ComponentMask`, `Arctangent2Fast`, `DepthFade`. A few short aliases exist for the names
nobody spells out: `Lerp`, `Dot`, `Cross`.

Grep `material/ue-material-api.mjs` when unsure — each entry lists its pins verbatim.

Output — `MaterialOutput` for a surface material, `MaterialOutputUI` for one whose domain is
User Interface (Final Color / Opacity / Opacity Mask instead of the full lit set).

`Custom` takes its own shape, because a Custom node's pins are declared per instance rather
than fixed by its class. Name the inputs and the HLSL body sees those names:

```js
{ id: "sdf", type: "Custom", desc: "RoundedRectSDF", outputType: "CMOT_Float1",
  inputs: ["UV", "Radius"], code: "float2 p = UV * 2.0 - 1.0;\n…",
  in: { UV: "uv", Radius: "radius" } }
```

The declared order is the pin order, each name must be a valid HLSL identifier, and
`outputType` is one of `CMOT_Float1` … `CMOT_Float4`. Reach for it when a few lines of HLSL
say the thing plainly and a dozen maths nodes would not — a signed distance field, say. See
`examples/material/ui-rounded-rect.spec.mjs`.

`Convert` (the editor's Break / Make Float*N* nodes) is shaped per instance too. `inputTypes`
gives each input's type — `Scalar`, `Vector2`, `Vector3`, `Vector4` — and `outputCount` how many
outputs it has; the pins are numbered `Input`, `Input2` … and `Output`, `Output2` …. Output types
and the component mappings go in `props`, and only the entries that differ from the default:

```js
{ id: "split", type: "Convert", inputTypes: ["Vector4"], outputCount: 4,
  in: { Input: "mask.RGBA" },
  props: { "ConvertMappings(1)": "(InputComponentIndex=1,OutputIndex=1)", …,
           NodeName: '"Break Float4"' } }
{ id: "rough", type: "Multiply", in: { A: "split.Output2", B: "scale" } }
```

Declare the outputs by `outputCount`, not by writing `ConvertOutputs` entries: the editor gives
the node as many outputs as that array is long, and the emitter pads it to the count. See
`examples/material/packed-mask-split.spec.mjs`.

`GetMaterialAttributes` and `SetMaterialAttributes` take their pins from the attributes picked
on the node. `attributes` lists them as `[pinName, attributeGuid]` in pin order — the Guid is the
engine's id for the material property, the name the label the editor shows (`BaseColor` on Get,
`Base Color` on Set). Get's input is `Input` and its first output `MaterialAttributes` passes it
through; Set's first input is `MaterialAttributes`, the set it starts from:

```js
{ id: "set", type: "SetMaterialAttributes", attributes: [["Base Color", "69B8D336…"]],
  in: { MaterialAttributes: "base", "Base Color": "tint" } }
{ id: "get", type: "GetMaterialAttributes", attributes: [["BaseColor", "69B8D336…"]],
  in: { Input: "set" } }
{ id: "out", type: "MaterialOutput", in: { "Base Color": "get.BaseColor" } }
```

Read the Guids off a real copy (`AttributeGetTypes(i)` / `AttributeSetTypes(i)`). See
`examples/material/attribute-override.spec.mjs`.

**Don't rewrite a primitive the engine already ships in the right shape** — gradients, easing
curves, panners, and `Noise` where the graph really is 3D. Reproducing those in HLSL buys
nothing and hides settings in a node nobody opens.

**Noise on a flat graph is not one of those cases.** `Noise` is a *3D* expression: every octave
interpolates eight corners, so on a UI material — or anything working on flat UVs — half of it
goes to an axis the result discards, on top of the branches for turbulence and tiling. So there
are three real options and they trade differently:

| | costs | gives up |
|---|---|---|
| engine `Noise` | most on a flat graph | — settings stay visible and tunable in Details |
| tiling texture | least | a texture to manage, tiling seams, look fixed at bake time |
| purpose-built 2D `Custom` | little — often far under the engine node | maths you own, opaque to anyone who does not open it |

A hand-written 2D noise is a normal answer here rather than a last resort. **Which one wins is a
measurement, not a rule** — put the candidates in a throwaway material and read the instruction
counts, and do not assume the direction. Whichever you pick, record it in the spec so the next
reader does not reopen the question with nothing to settle it on.

If you do write one, prefer an integer bit hash to `frac(sin(dot(...)))`. The sine form is
precision-dependent: it holds up in full float on desktop, and bands or repeats once the
coordinates grow large or the target runs half precision.

**Named reroutes** are how a large graph stays readable: a declaration names a value once, and
a usage picks it up anywhere with no wire drawn between them. Both ends derive their Guid from
the name, so the spec only states it. **In a spec that uses blocks this is not a preference —
it is how one block reaches another**, because a direct wire between blocks draws across the
whole page.

```js
{ id: "pulseDecl", type: "NamedRerouteDeclaration", name: "Pulse", in: { Input: "sine" } },
{ id: "pulseA",    type: "NamedRerouteUsage",       of: "Pulse" },
{ id: "mul",       type: "Multiply", in: { A: "mask", B: "pulseA" } },
```

Pasting is safe in both directions — a usage looks for its declaration among the pasted
expressions first and falls back to the material, and a declaration only regenerates its Guid
when the target material already has that one, rewriting the pasted usages to match. Give a
declaration `color: "(R=..,G=..,B=..,A=1.000000)"` and every usage of it picks up the colour —
worth setting when it helps you scan, and fine to leave off. A plain `Reroute` (just `Input`)
is there too, for tidying a single wire.

A declaration terminates its chain, so auto-layout parks it in the last column; pin `x`/`y` on
declarations when the drawing matters.

**End every root-bound value in a terminal reroute.** Unreal drops the pasted `MaterialOutput`,
so the root pins are the one thing the reader wires by hand, and they need something named to
wire from. Name each one `Out_<PinName>` and give them all one colour reserved for terminals:

```js
const TERMINAL = "(R=1.000000,G=0.150000,B=0.400000,A=1.000000)";

{ id: "outColor",   type: "NamedRerouteDeclaration", name: "Out_FinalColor", color: TERMINAL,
  in: { Input: "finalColor" } },
{ id: "outOpacity", type: "NamedRerouteDeclaration", name: "Out_Opacity",    color: TERMINAL,
  in: { Input: "opacity" } },
{ id: "out", type: "MaterialOutputUI",
  in: { "Final Color": "outColor", Opacity: "outOpacity" } },
```

A declaration has an output pin, so it drives the root directly — no usage node, and nothing
stray left over after the paste. Keep the terminal colour off the palette the value reroutes use.

**Material functions** come in two halves. `FunctionInput`/`FunctionOutput` are ordinary
expressions, so a spec emits a function's *body* like any other graph. Calling one needs
`MaterialFunctionCall`, whose pins come from the asset it points at:

```js
{ id: "space", type: "MaterialFunctionCall",
  function: "/Game/UI/MaterialFunctions/MF_UI_RectSpace",
  inputs: ["UV", "Offset"],
  outputs: ["Centre", "Half"],
  in: { UV: "uv", Offset: "offset" } }
```

**Read a function's pins off the asset, not off a document.** A guide that grew alongside a
function describes several of its versions at once, superseded sections included. Ask the asset,
and cite what it answered.

**Build the function before the caller** — a call can only take its pins from an asset that
already exists. The ids are optional: name the function and its inputs and the wires come in
(verified on UE 5.8; `reference/ENCODING.md` has the Guid mechanics if a version ever stops
doing that). Give an entry as a bare `"UV"` rather than `["UV", "8C1D…"]` and nothing is lost.

**Wire every static-bool input the function declares.** A `FunctionInput` of StaticBool type
drives a `StaticSwitch` inside the function, and leaving it unconnected makes the whole material
fail to compile — `bUsePreviewValueAsDefault` does not cover it, though scalar and vector inputs
are safe to leave off. Drive it from a `StaticBool` when the choice is fixed for this material,
or a `StaticBoolParameter` when an instance should pick. Not a `StaticSwitchParameter`: that node
is a switch with its own `A`/`B` inputs, so used only for its value it fails with
`(Node StaticSwitchParameter) Missing A input` the moment its branch is compiled — which is only
when an instance turns the path on, so the master's default permutation still compiles.

Recognise it by the symptom: `Failed to compile Material for platform PCD3D_SM6, Default Material
will be used in game`, naming no node and no input. Nothing else in the log points at it.

Not included: Substrate/Strata slabs, the custom-output family, and composites with their pin
bases — subgraph plumbing with its own rules.

**Regenerating:** `node material/generate-ue-api.mjs <engine root>`. Run it when moving to a
new engine version; pin names do change between versions.

**Hand-written overlay:** `material/material-nodes.mjs` adds only what the headers cannot express —
the inline literal pins (a Constant's number is not an `FExpressionInput`), TextureSample's
collapsed pins, and `pinDefaults`. A value lives *twice* in T3D, as an expression property
and as the pin's `DefaultValue`, and Unreal reads the pin when pasting, so a node whose two
copies disagree renders correctly but pastes in with the wrong number. `emitT3D` refuses to
emit when they drift, comparing only the channels the pin shows — a Constant3Vector's alpha
lives in the property and never on its rgb pin.

`reference/ENCODING.md` documents the serialisation format. `node reference/survey.mjs
<file.t3d>` prints the pin encoding of any Material Editor copy — use it to check a node
whose entry is marked `pinNamesVary`, where the label depends on the node's own settings.

## Parameter groups

A material with more than a handful of parameters is unusable in the instance editor until they
are grouped. Grouping is two separate things stored in two separate places, and only one of them
travels with the graph:

| | Stored on | Travels in the T3D |
|---|---|---|
| Which group a parameter is in, and its order **within** that group | the expression | **yes** |
| The order the **groups themselves** are listed | the asset (`ParameterGroupData`) | **no** |

Set the first on any parameter expression through ordinary `props` — `SortPriority` is an int, and
`" | "` in a name nests one group under another:

```js
{ id: "edgeWidth", type: "ScalarParameter",
  props: { DefaultValue: "0.060000", ParameterName: '"EdgeWidth"',
           Group: '"Burn | Edge"', SortPriority: "0" } }
```

Do not write that on each node by hand. Keep one table and derive the props from it, so a new
parameter cannot be added to the graph while being forgotten in the grouping:

```js
const GROUP = { EdgeWidth: ["Burn | Edge", 0], EdgeColorInner: ["Burn | Edge", 1], /* … */ };

const grouped = (nodes) => nodes.map((n) => {
  const name = n.props?.ParameterName?.replace(/"/g, "");
  const g = name && GROUP[name];
  return g ? { ...n, props: { ...n.props, Group: `"${g[0]}"`, SortPriority: String(g[1]) } } : n;
});
```

The second — group order — has no home in the graph. Left unset every group sits at priority 0
and the editor falls back to **alphabetical**, which is almost never the order the parameters
should be read in. It is a struct array on the material, so it goes on the page as its own paste
block (see *One paste block per destination* below), built from the same source as the graph:

```js
const GROUP_ORDER = ["Timing", "Burn", "Burn | Edge", "Colour", "Shape"];

const groupPriorityLiteral = () =>
  "(" + GROUP_ORDER.map((g, i) => `(GroupName="${g}",GroupSortPriority=${i})`).join(",") + ")";
```

That literal pastes onto **the output node's Details → Parameter Group Priorities**. Order the
groups by what the artist reaches for first, not alphabetically — that is the whole point of
setting it, and it means group names never need a numeric prefix to sort.

## Build guides — more than one section

A guide for an effect is prose, an emitter stack and several graphs on one page, material and
Niagara together. Give the spec a `sections` array instead of nodes at the top level:

```js
export default {
  title: "Projectile Trajectory Indicator",
  sections: [
    { type: "prose",    heading: "What this builds", body: "…" },
    { type: "stack",    heading: "Emitter stack", emitter: "NS_X", stages: [ … ] },
    { type: "niagara",  heading: "…", script: "SNM_X", nodes: [ … ] },
    { type: "material", heading: "…", material: "M_X", nodes: [ … ] },
  ],
};
```

**This skill is written in English; the page you build is not.** `title`, `summary`, a section's
`heading` and `body`, and the `pasteHeading` / `pasteSub` overrides are author-supplied prose —
**write them in the language the user is speaking**, translating as you go. Every example here is
English so that nothing about the skill implies a language for the page; copying an example's
wording verbatim into a page for a Korean-speaking user is the mistake this note exists to
prevent. Only the fixed chrome — the eyebrow and the select button — stays English, alongside
Unreal's own names. Read the page back before publishing it.

**Write the page to the person doing the work.** A `body` is an instruction — "paste into an
empty material, then wire `Out_FinalColor` into `Final Color`" — not a defence of how the graph
was built. Design rationale, pipeline mechanics and what the emitter does belong in the spec's
own comments or in the project's doc; on the page they read as the author talking to themselves.
The test: every sentence should tell the reader something they have to *do* or *decide*.

**One paste block per destination.** A graph's T3D carries expressions only. Anything stored on
the asset rather than on an expression — group display order (*Parameter groups*, above) is the
usual one — does not travel with it, and silently comes out alphabetical or empty. Give each such
value its own block with its own copy button, using the same markup the graph blocks use so the
page's existing handler picks it up:

```js
{ type: "prose", heading: "Parameter group order", body: `
<div class="src-head">
  <div><h3>Paste the group order</h3><p class="sub">Select the output node, then Ctrl+V
  over Details &rarr; Parameter Group Priorities.</p></div>
  <button type="button" data-copies="group-priorities">Select array</button>
</div>
<pre id="group-priorities">${literal}</pre>` }
```

Generate the literal and any list beside it from the same constant the graph nodes read, so the
page cannot drift from the material as parameters are added.

Same `build.mjs`, same publish step. `reference/BUILD-GUIDES.md` has the section types, the
stack spec, and how to read a stack off a shipped system instead of transcribing it.
`examples/guides/projectile-trajectory.spec.mjs` is a worked one — its material section sits beside the Niagara that feeds it.

## Known limits

- **Node titles follow Unreal's own caption**, via a local patch to the vendored renderer
  (`vendor/PATCHES.md`). A parameter draws as its parameter name, a named reroute declaration
  as its variable, a `Custom` as its `desc`, and anything else falls back to the class name the
  way blueprintue.com does. A `NamedRerouteUsage` carries its variable in `Desc`, because its
  link to the declaration is a Guid the renderer cannot resolve on its own. **Re-vendoring
  drops the patch.**
- **A pasted comment box does not drag its contents until it is reselected.** Which nodes a box
  moves is `UEdGraphNode_Comment::NodesUnderComment`, which is private and not a `UPROPERTY` —
  it is never serialised, and Slate rebuilds it on selection but skips the pass while the
  widget still has no desired size, which is exactly the state a freshly pasted box is in. So
  it cannot be carried in the T3D. Click away and select the box again (or resize it once) and
  group dragging works from then on.
- **Inline value fields are not drawn.** bue-render disables pin inputs for material nodes,
  so a constant shows its pins but not its numbers.
- **`MaterialOutput` is display-only on paste.** Unreal allows one root per material and
  drops the pasted one; every other node still comes in. End each root-bound value in an
  `Out_<PinName>` terminal reroute so the reader has something named to wire it back to.
- **A material built through the Python API comes out structureless.** `MaterialExpressionComment`'s
  `SizeX`/`SizeY` and `NamedRerouteUsage`'s `Declaration` are protected, so a script cannot size a
  comment box or bind a usage to its declaration: the graph lands as a flat depth-sorted field with
  no blocks and no reroutes. Scripting the build is a convenience route for automation only —
  **the T3D paste is what carries the structure**, and it is what a build guide documents.
  Four things fail quietly on that route:
  - Ask the expression for its input names rather than keeping a table. A node with one unnamed
    input — `Saturate`, `OneMinus`, `ComponentMask` — reports it as the empty string, not
    `"Input"`, and `connect_material_expressions` just returns false when the name is wrong.
  - `ParameterGroupData` needs `modify()` on the editor-only data before the array is written
    back; without it the write is dropped in silence, and `recompile_material` regenerates the
    array and discards the priorities anyway.
  - Python driven over an MCP bridge does not run on the game thread, so `IsInGameThread()`
    ensures fire throughout. The work mostly lands, but nothing about it is guaranteed.
  - Validate a package path before handing it to `create_asset`. A malformed one does not raise:
    the editor opens a modal message box, which blocks the game thread, and every later call
    queues behind it. A shell that rewrites POSIX-looking paths is the usual way one gets in.
- **Keep a Custom HLSL body ASCII.** The renderer mangles non-ASCII characters when it
  prints the code inside the node. The T3D itself carries them fine, so this costs nothing but
  readable comments.
- **Fullscreen is removed when the page cannot have it.** The renderer's button calls
  `requestFullscreen()` and resizes the frame whether or not the request is granted; inside
  the artifact viewer it never is, so the frame would grow to screen height with no way back.
  The page drops the button when `document.fullscreenEnabled` is false, and keeps it where it
  works — the Pages demo, or the file opened directly.
- **One-click copy is impossible in an artifact.** The viewer frames the page cross-origin
  with `sandbox="allow-scripts allow-same-origin allow-forms"` and no `allow` attribute, so
  `clipboard-write` is never delegated and `navigator.clipboard.writeText()` always rejects.
  The button therefore selects the block — which needs no permission — and the reader presses
  Ctrl+C. Do not "fix" it by reaching for the Clipboard API again.
- The renderer's own toolbar offers an export button that does nothing inside an artifact —
  the viewer sandbox blocks downloads. Harmless, but do not point users at it.

## Files

Paths are relative to the **plugin root** — two levels up from this file.

| | |
|---|---|
| `build.mjs` | CLI: spec → self-contained HTML, for both domains |
| `material/emit-t3d.mjs` | spec → T3D, including GUIDs and `LinkedTo` wiring |
| `material/material-nodes.mjs` | the node table |
| `material/ue-material-api.mjs` | generated pin names and output shapes, straight from the engine |
| `material/generate-ue-api.mjs` | regenerates that table from an installed engine |
| `lib/` | `layout.mjs` (dependency layout, block boxes), `t3d.mjs` (GUIDs), `stack.mjs` and `prose.mjs` (guide sections) — shared with `niagara-graph` |
| `page.template.html` | page shell; graph panel stays in the engine's dark palette |
| `vendor/` | bue-render (MIT, from blueprintue-self-hosted-edition) |
| `scripts/build-site.mjs` | builds the Pages demo from every example |
| `reference/` | `ENCODING.md` — the T3D format; `survey.mjs` — read a shape off a real copy |
| `reference/BUILD-GUIDES.md` | the `sections` spec: prose, stack, and graphs on one page |
| `examples/guides/` | worked build guides |
| `examples/material/` | working specs; `docs/preview.png` is a headless-Chrome shot of the first |

Everything is inlined at build time because the Artifact CSP blocks every external host.
`build.mjs` refuses to build if the vendored CSS ever gains a non-`data:` `url()`.
