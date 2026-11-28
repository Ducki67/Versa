## ItemShop config. **`../public/ItemShop/`**
This folder contains the V1, V2 and V3 json formats of the itemshops.

This can be changed manually dpeneding what chapter and season you use, recomeneded to make a automated script or shoprotator to generate shops better and faster.

***Versions***
- V1    - Chapter 1 - Chapter 2 S4 (v14.30)
- V2    - chapter 2 S4 (14.40) - Chapter 3 S4 (v22.40)
- V3    - Chapter 4+


***How it works***
- The backend picks the file that matches the player's version, edits apply without a restart
- Leave a file empty (or without offers) to use the automatic daily rotation instead
- Set `"hidden": true` on an offer or section to turn it off without deleting it
- A broken file is ignored and the last good shop stays up

***Offer fields (all versions)***
| Field | What it is |
|-|-|
| `items` | The items the offer grants, for example `["AthenaCharacter:CID_028_Athena_Commando_F"]`. More than one item makes it a bundle |
| `price` | Price in V-Bucks |
| `regularPrice` | Optional, a higher price here shows the offer as on sale |
| `tileSize` | Optional tile size (see below) |
| `displayAssetPath` | Optional display asset, in the form `/Game/Catalog/DisplayAssets/DA_Featured_<name>.DA_Featured_<name>` |
| `newDisplayAssetPath` | Optional, V2 and V3 only, the `DAv2_` display asset |
| `row` | V3 only, which row of the section the offer goes in (1, 2, 3...) |

***shop_v1.json***
`featured` and `daily` lists of offers. Tile sizes: `Normal` (featured default), `Small` (daily default).

***shop_v2.json***
A `sections` list, each with an `id`, `name` and `offers`. Tile sizes: `Normal`, `Small`, `DoubleWide`. The sections show up in the shop in the order they are listed.

***shop_v3.json***
Same as V2, plus an optional `category` per section and `row` per offer. Tile sizes: `Size_1_x_1`, `Size_1_x_2`, `Size_2_x_2` and so on.
