# Clicker Labs: paid features

Enter these in the Monetization step on MakerLab's Generator Management Platform.
App membership type: `partial_buyout` (the app is free, users buy features).

Prices live on the platform, never in the code. The app shows whatever MakerLab
sends, so a price change or a discount needs no new build. A `functionKey` can't
change once published, because purchases are stored against it.

## 1. Clicker Labs Pro

| Field           | Value |
| --------------- | ----- |
| functionKey     | `pro_pack` |
| functionName    | Clicker Labs Pro |
| functionDesc    | Every ready-made clicker in the starter kit, 3D characters, the ice cream builder, all wall patterns or your own, and a secret message engraved underneath. For personal use. |
| originPrice     | 14.99 USD |
| Enable discount | No |

## 2. Commercial license

| Field           | Value |
| --------------- | ----- |
| functionKey     | `commercial_eeee` (reserved by MakerLab) |
| functionName    | Commercial License |
| functionDesc    | Sell physical prints of clickers made with Clicker Labs. Includes Clicker Labs Pro. |
| originPrice     | 59.00 USD |
| Enable discount | No |

MakerLab doesn't know that this license includes Pro. The app handles that: it
checks `commercial_eeee` for people who own the license but not `pro_pack`.

License text (`permissionScope`, HTML):

```html
<p>Permission to sell physical prints of clickers made with Clicker Labs. Digital files (STL, 3MF and project files) may not be sold or shared.</p><p>This covers only what Clicker Labs provides. You need the rights to any picture, logo or character you add yourself.</p><p><strong>Attribution required</strong> for clickers made with emoji: "Emoji artwork: Twemoji by Twitter and other contributors, CC BY 4.0".</p>
```

## Export limit

None. Leave it unset so everyone can export as often as they like.
