This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Starter kit

All saved clickers live in [starter-kits/](./starter-kits), one JSON file per item.

- For a complete clicker, use **Save** and copy the downloaded `.makerlab.json` into that folder. Open **Starters → Picture clickers** to load it.
- To place a clicker in a group, add a `category` field next to its `name`, spelled exactly as in `KIT_CATEGORIES` in [lib/starterKits.ts](./lib/starterKits.ts). Anything else is listed under Others. Categories with no clickers stay hidden.
- Refresh the page to discover new files. No index or import list needs updating. Commit the JSON files and redeploy to publish them. Include only designs and artwork you want to share.

During local development on localhost, **Starters → Add this clicker to the starter kit** saves the current clicker directly to this folder, in the category chosen above the button, as **Free for everyone** or **Pro only**. Each click creates a separate file. Click the Free or Pro label on a card to change it later, or edit the file: `"pro": true` makes a clicker Pro, and leaving the field out makes it free. The trash button removes the selected file after confirmation. Production builds are read-only. The built-in sculpted 3D models still use code in `lib/starters.ts`, and customized copies can be saved as complete clickers.

### Settings of the 3D clickers

Each kind of setting looks different, so it is clear what it will do:

- **Changes the model:** picture tiles of that model. Add the choice to [lib/starterModels.ts](./lib/starterModels.ts), then run `node tools/option-pictures/render.mjs` and open http://localhost:5199 to draw its picture into `public/options/`.
- **Changes a colour:** round swatches, in [components/StarterControls.tsx](./components/StarterControls.tsx).
- **On or off, or how much:** switches and sliders, in the same file.

New starters include a 3D thumbnail of the assembled clicker in the JSON's optional `preview` field. Older files and Save downloads render automatically when you browse the kit. If you edit the design by hand, remove `preview` to regenerate the image in the gallery.

## Remove shadows

**Custom → Picture clean-up → Remove shadows** evens out drop shadows on a plain background and darker shading on the subject before the picture is traced. It is off by default and saved with the project. It runs on the pixels in [lib/shadows.ts](./lib/shadows.ts), before the tracer sees them. Outlines, small marks and very dark areas are left alone. Photos with busy backgrounds only improve partly.

## My filaments

**My filaments** holds the spools you own, and **Only my filaments** prints the clicker with nothing else. Designs keep their own colours, so turning it off brings them back. The spools are saved in the browser, not in the project, so a shared design adapts to whoever opens it.

**Mix shades by layering** works like HueForge: a thin layer of one filament over another lets the lower one shine through, so yellow over black prints as a dark yellow and yellow over white as a light one. It applies to the flat colours and lettering on the button top. The shell and the 3D starters use the closest whole filament.

- [lib/filaments.ts](./lib/filaments.ts) predicts the colours and picks the mixes. A filament hides what is below it by `sqrt(thickness / (TD / 10))`, the relation used by [AutoForge](https://github.com/hvoss-techfak/AutoForge). TD is the transmission distance HueForge lists. Starting values follow [Prusa's table](https://help.prusa3d.com/article/hueforge-filament-transparency-values-and-hexcodes_762314).
- [lib/build.ts](./lib/build.ts) makes the stacks as separate, touching parts. Each change of filament sits on a layer line, so slice at the layer height chosen in the panel (0.2 mm first layer). The 3MF carries both. In MakerLab, the export passes on the layer height.

## Scale check

**Scale** in the 3D view rests the clicker on a see-through, life-size hand (180 mm, wrist crease to middle fingertip). The hand is preview only and never exported.

The model is [Human Left hand 3d model free](https://sketchfab.com/3d-models/human-left-hand-3d-model-free-429c60007456450c82df9b3481a79b93) by iGauravRajput, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), so keep the credit shown under the hand. It was scaled, posed and smoothed, and its skin texture removed, by [tools/blender/hand.py](./tools/blender/hand.py), which writes `public/models/hand.glb`.

## MakerLab

The studio also runs as a [MakerLab](https://makerworld.com/en/makerlab) app. MakerLab only hosts static files, so that version is built with Vite ([vite.config.ts](./vite.config.ts), [index.html](./index.html), [makerlab/](./makerlab)) from the same components. The website still uses Next.js.

- `pnpm dev:makerlab` serves it on http://localhost:5174. Opened directly it downloads files itself, like the website. To test inside MakerLab's local host, start that from their developer kit with [makerlab/config.local.json](./makerlab/config.local.json).
- `pnpm package:makerlab` builds `dist/` and `dist.zip`, the file to upload. MakerLab's upload check wants everything inside one top-level folder, so the ZIP contains `dist/`. Starters are packed at build time, so rebuild after changing `starter-kits/`.
- [makerlab/config.production.json](./makerlab/config.production.json) holds the release CSP and sandbox settings. A new external host must be added there and entered on the platform, or it is blocked without an error.
- `makerlab/sdk/` is MakerLab App SDK v1.1.1, unmodified. Replace both files to update it.
- Inside MakerLab, exports go through `sdk.export()` ([MakerLabHost.tsx](./makerlab/MakerLabHost.tsx)). The 3MF is sent as OBJ + MTL ([exportObj.ts](./lib/exportObj.ts)) and MakerLab builds the file. **Save** hands over a zip, which **Open** reads.
- Pro and the commercial license are sold by MakerLab. [lib/pro.ts](./lib/pro.ts) decides what is Pro, [components/Pro.tsx](./components/Pro.tsx) shows the upgrade screen, and [makerlab/paid-features.md](./makerlab/paid-features.md) lists what to enter on the platform. The website has no payments, so everything is unlocked there.
- A new wall pattern is Pro unless it is added to `FREE_TEXTURES`. A free kit clicker keeps its own Pro pattern or message for free.
- Load files from `public/` with `asset()` from [lib/assets.ts](./lib/assets.ts). Absolute paths break in MakerLab.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
