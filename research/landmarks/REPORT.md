# Jersey landmark catalogue

146 entries in [landmarks.json](landmarks.json); generic tower dimensions and all mapped tower footprints in [tower_types.json](tower_types.json). Compiled 14 December 2026.

**Photos:** 517 references (Wikimedia Commons, plus 15 from Geograph Channel Islands) (138 entries have 2 or more, 3 have 1, 5 have none). 65 of 71 spot-checked thumbnail URLs returned HTTP 200. No images were downloaded.

## How far to trust it

- **Coordinates:** each entry names its source. Most are OpenStreetMap centroids, cross-checked against Wikidata or the Government of Jersey Historic Environment Record (HER) where they exist (`coord_cross_checks` gives the gap in metres).
- **Footprints:** minimum bounding rectangles of OpenStreetMap outlines. For castles, parks and reservoirs they are site extents, not building sizes.
- **Heights:** mostly not published. Anything without a source says `unverified`; take those from LiDAR/DSM.
- **Descriptions and colours:** written for modelling. Where `materials_source` says visual or unverified, they come from general knowledge and need checking against photos.
- **Photos:** chosen by text, category and location matching, then filtered by hand on titles only. I have not looked at the images, so review them before using one as a texture or shape reference. Geograph items are about 640 px, not 1280 px. Those with `found_by` geotag are only nearby, and may show something else. Follow each file's licence and credit the author.
- **Parishes:** point-in-polygon on OpenStreetMap parish boundaries (nearest parish for offshore points).
- **Not used:** theislandwiki.org blocks automated access, and the two Jersey Heritage conservation PDFs (48 MB and 92 MB) exceed the download limit. Both are worth reading by hand for castle heights.

## Conflicting sources

| Landmark | Conflict |
|---|---|
| Kempt Tower diameter | HER 54 ft (16.5 m); Wikipedia 27 ft (8.2 m); OSM outline 14.1 m (used) |
| Icho Tower height | HER 28 ft (8.5 m); martellotowers.co.uk 39 ft (12 m) |
| Noirmont Tower | Wikipedia 23 ft high, 26 ft across; OSM 10 m high, 10.6 m across |
| Victoria Tower diameter | Wikipedia 32 ft (9.8 m); OSM outline 7.3 m |
| St Catherine's Breakwater | HER half a mile (805 m); web listing 700 m |
| La Hougue Bie mound width | Société Jersiaise 58 m; gov.je guidance 55 m |
| Val de la Mare / Queen's Valley dam height | Jersey Water 32.8 m / 24 m; Wikipedia 29 m |
| St Peter's spire | 36.5 m (Wikipedia); other listings 123-124 ft (37.5-37.8 m) |

## The 15 hero landmarks: modelling notes

Figures without a citation here are cited in `landmarks.json`. "OSM" means measured from the OpenStreetMap outline (minimum bounding rectangle). "Visual" means my own description from general knowledge: check it against the photos before modelling.

**General rule for heights:** no open text source gave wall, keep or roof heights for most of these. Take them from a LiDAR surface model (DSM minus terrain), then check silhouettes against the photos.

### 1. Mont Orgueil Castle (`mont-orgueil-castle`)
- **Plan:** concentric and irregular, wrapping a granite headland. About 144 x 89 m (OSM, long axis 016°).
- **Parts, low to high:** lower (outer) ward with gatehouses facing Gorey harbour; middle ward with the Grand Battery (c.1560, faces west); upper ward; keep, extended into a D-shaped bastion in 1551 (Wikipedia).
- **Heights:** unverified throughout.
- **Features:** walls grow straight out of bare rock; seaward side keeps tall medieval work, landward side is lower and thicker Tudor artillery work; German observation positions on top of the keep are disguised as medieval work.
- **Materials:** granite; visual colour pink-brown to grey.

### 2. Elizabeth Castle (`elizabeth-castle`, with `hermitage-of-st-helier`)
- **Plan:** long rocky islet. Castle outline 432 x 169 m (OSM, 030°); whole islet including the southern rocks about 943 m on its long axis.
- **Parts:** Outer Ward (nearest the causeway), King William's Gate (c.1668), Lower Ward (1626-36: barracks around a parade ground), Upper Ward (from 1594: Queen Elizabeth Gate, upper and lower keeps, two 16th-century houses). Fort Charles lies between the outer works (Wikipedia, HER).
- **Hermitage:** separate rock to the south, reached by the breakwater; oratory footprint 5.6 x 3.6 m (OSM).
- **Heights:** unverified. **Breakwater length:** unverified.
- **Access:** tidal causeway; model it so it can flood.

### 3. La Corbiere Lighthouse (`la-corbiere-lighthouse`)
- **Plan:** circular tower, footprint 8.5 m (OSM), on a circular railed platform on a rock about 500 m offshore.
- **Heights:** tower 19 m; lamp 36 m above high water springs.
- **Parts, bottom up:** plain plinth; gently tapering shaft with smooth rustication, door and small windows; deep cornice; gallery with iron balustrade; glazed lantern; domed roof.
- **Colour:** white-painted concrete.
- **Site:** artificial causeway (floods) and long steep steps. Individual part heights unverified.

### 4. Fort Regent (`fort-regent`, `fort-regent-leisure-roof`)
- **Plan:** 424 x 200 m (OSM, 039°). Two bastions (east and west) and four redans (two south, two north), dry ditches north, east and south, glacis 210 m long to the south.
- **Walls:** west curtain 5.5 m thick on the cliff edge. Rampart heights unverified.
- **Roof:** long coffin-shaped white corrugated-metal roof with a wavy profile, central dome, patent glazing at both ends, deep fascia over a glazing band. Sports-centre outline 322 x 132 m (OSM). Height unverified.
- **Status:** regeneration delayed in late 2026; model the building as it stands.

### 5. St Aubin's Fort (`st-aubins-fort`)
- **Plan:** central tower (1542), remodelled as a keep, inside curtain walls with bastions and mid-wall redans (1730s); pier rebuilt 1680-1700 (HER).
- **Tower top:** machicolations like the Conway towers; traversing gun platform with embrasure.
- **Dimensions:** all unverified. OSM has no fort outline; an adjacent platform polygon is 190 x 101 m.
- **Also:** German concrete strongpoint near the north-west bastion.

### 6. Grosnez Castle (`grosnez-castle`)
- **Plan:** roughly circular enclosure, curtain about 250 m long; open to cliffs about 60 m high on north, east and west.
- **Parts:** gatehouse (the only tall element: passage with portcullis groove and drawbridge pit); two D-shaped flanking towers about 2 m high; two more towers east and west; rock-cut ditch in front; low building footings inside.
- **Gatehouse height:** unverified. Site polygon 92 x 71 m (OSM).

### 7. La Rocco Tower (`la-rocco-tower`)
- **Plan:** circular tower, 11.9 m diameter (OSM), inside an oval gun battery on a rock.
- **Levels:** four. Walls batter steeply for about 3 m, then rise vertically.
- **Details:** basement without openings; raised first-floor door with "1800" stone and granite steps; square loopholes on floors 1 and 2 with cambered windows above; four doubled machicolations; parapet.
- **Battery wall:** tall dressed granite, in places as high as the tower (HER); narrow landward gate up curving steps.
- **Height:** unverified.

### 8. Seymour Tower (`seymour-tower`)
- **Plan:** square, about 7.4 x 7.1 m (OSM), walls tapering outward at the base, with a gun battery at its foot.
- **Levels:** four: magazine basement, entrance level with loopholes, upper level, roof.
- **Details:** raised door with "GR 1782" keystone and window over it.
- **Height:** unverified. **Site:** tidal islet 2 km offshore.

### 9. La Hougue Bie (`la-hougue-bie`)
- **Mound:** 12.2 m high, about 58 m across (55 m in one government source). Circular, grassed.
- **Passage:** 20.4 m long with three side chambers; low entrance on the east side (side is visual).
- **Summit:** two joined medieval chapels (12th and 16th century) in granite with steep roofs. Chapel dimensions unverified.

### 10. MP2 "Radio Tower", La Corbiere (`mp2-radio-tower-corbiere`)
- **Plan:** round concrete tower, footprint 13 x 12.8 m including the base block (OSM).
- **Height:** 17.8 m; walls at least 2 m.
- **Storeys:** basement plus five, each with one wide seaward observation slot (most now blocked); three defensive embrasures on the land side.
- **Additions:** single-storey entrance and store; post-war glazed control room and external ladders on the roof.
- **Related:** MP3 (`mp3-tower-les-landes`) has 7 floors and 2 m walls; its height is unverified. MP1 at Noirmont is 16 m with 4 observation floors.

### 11. Royal Square with States Building and Royal Court (`royal-square`, `states-building-royal-court`)
- **Square:** irregular, about 96 x 45 m (OSM), granite paved.
- **Statue:** gilded lead George II (life size) on an 1819 granite pedestal; pedestal height unverified.
- **Royal Court (1866/77):** Italianate, rusticated granite ground floor, seven bays of segmental-headed windows, pedimented first-floor windows, heavy oversailing cornice.
- **States Chamber (1887):** five tall round-headed windows between Corinthian pilasters, pediment above. Library with domed tower adjoins.
- **Footprint:** 82 x 22 m (OSM). Eaves and ridge heights unverified.

### 12. Town Church (`st-helier-town-church`)
- **Plan:** cruciform, 39.5 x 23.9 m (OSM, long axis 080°).
- **Parts:** 12th-century nave and chancel; north transept and chapel 13th century; square crossing tower rebuilt c.1440; no spire.
- **Heights:** tower and ridge unverified.

### 13. St Brelade's Church and Fishermen's Chapel (`st-brelades-church`, `fishermens-chapel`)
- **Church:** cruciform with north aisle (1537), 31.8 x 17.4 m (OSM, 086°), squat tower, steep Gothic-pitch roofs.
- **Chapel:** single cell, 14.8 x 6.9 m (OSM), steep roof, detached in the same churchyard.
- **Setting:** walled churchyard at beach level.
- **Heights:** unverified. Pink-granite colour is visual.

### 14. Central Market (`central-market`)
- **Plan:** near rectangle, 97.7 x 45.1 m (OSM, 009°).
- **Elevations:** dressed granite; six gable ends to Halkett Place, ten bays to Beresford Street; round-headed arches of varying height filled with railings and radial grilles; finials on the gables; decorated cast-iron gates.
- **Interior:** covered hall with glazed roof and a central fountain (visual).
- **Heights:** unverified. OSM tags two levels.

### 15. St Catherine's Breakwater (`st-catherines-breakwater`)
- **Length:** half a mile, about 805 m (HER); another listing says 700 m. Trace the true line from imagery.
- **Section:** two coursed masonry walls with rock fill on a rubble mound; lower quay on one side, higher walkway behind a granite parapet; central wall between.
- **Materials:** local conglomerate blocks up to 15 t, granite copings and setts.
- **End:** rounded head with a 9 m light. Deck heights and width unverified.

**Next in line:** St Thomas' Church (tower and spire 59.7 m, the best-documented church), Archirondel Tower (12.65 m, red and white), La Collette chimney (106 m), Fremont Point mast (139 m).


## Summary table

| Name | Category | Parish | Lat, lon | Key size | Photos |
|---|---|---|---|---|---|
| Mont Orgueil Castle **(hero 1)** | castle | St Martin | 49.19948, -2.01918 | 144 x 88 m (extent) | 4 |
| Elizabeth Castle **(hero 2)** | castle | St Helier | 49.17679, -2.12514 | 432 x 169 m (extent) | 4 |
| Hermitage of St Helier and Elizabeth Castle breakwater | chapel / breakwater | St Helier | 49.17338, -2.12482 | 6 x 4 m (extent) | 4 |
| Grosnez Castle **(hero 6)** | castle ruin | St Ouen | 49.25749, -2.24667 | 92 x 71 m (extent) | 4 |
| Fort Regent **(hero 4)** | fort (Georgian) | St Helier | 49.18151, -2.10520 | 424 x 200 m (extent) | 4 |
| Fort Regent Leisure Centre roof | modern landmark roof | St Helier | 49.18130, -2.10572 | 322 x 132 m (footprint) | 4 |
| St Aubin's Fort **(hero 5)** | fort on tidal islet | St Brelade | 49.18428, -2.16124 | none verified | 4 |
| La Crete Fort | coastal fort | St John | 49.25153, -2.11182 | 30 x 16 m (extent) | 4 |
| Fort Leicester | coastal fort | Trinity | 49.24027, -2.08167 | 49 x 32 m (extent) | 4 |
| L'Etacquerel Fort | coastal fort | Trinity | 49.23829, -2.06697 | 61 x 35 m (extent) | 3 |
| Fort Henry | coastal fort | Grouville | 49.18589, -2.03452 | 47 x 45 m (extent) | 4 |
| La Rocco Tower **(hero 7)** | coastal tower | St Brelade | 49.19830, -2.23425 | 12 x 12 m (footprint) | 4 |
| Seymour Tower **(hero 8)** | coastal tower | Grouville | 49.15761, -2.00778 | 7 x 7 m (footprint) | 4 |
| Icho Tower | coastal tower | St Clement | 49.14822, -2.04824 | tower height 8.5 m | 4 |
| Archirondel Tower | coastal tower | St Martin | 49.21198, -2.02357 | tower height 12.65 m | 4 |
| Le Hocq Tower | coastal tower | St Clement | 49.16681, -2.06185 | 6 x 6 m (footprint) | 4 |
| Kempt Tower | Martello tower | St Ouen | 49.22118, -2.22750 | tower height 10.7 m | 4 |
| Lewis's Tower | Martello tower | St Ouen | 49.22969, -2.23447 | tower height 10.1 m | 4 |
| First Tower (St Aubin's No.1) | coastal tower | St Helier | 49.19455, -2.12844 | 8 x 8 m (footprint) | 1 |
| Ouaisne Tower | coastal tower | St Brelade | 49.17977, -2.18517 | 9 x 9 m (footprint) | 4 |
| Portelet Tower (Janvrin's Tomb) | Martello tower | St Brelade | 49.16998, -2.17754 | tower height 5.2 m | 4 |
| Victoria Tower | Martello tower | St Martin | 49.20252, -2.02082 | tower height 10.1 m | 4 |
| Nicolle Tower | observation tower / folly | St Clement | 49.17345, -2.07025 | 8 x 6 m (footprint) | 4 |
| Greve de Lecq Tower | coastal tower | St Ouen | 49.24598, -2.20102 | 9 x 9 m (footprint) | 4 |
| Noirmont Tower (La Tour de Vinde) | Martello tower / daymark | St Brelade | 49.16522, -2.16800 | tower height 7.0 m | 4 |
| La Corbiere Lighthouse **(hero 3)** | lighthouse | St Brelade | 49.17984, -2.25010 | tower height 19 m | 4 |
| Sorel Point Lighthouse | lighthouse | St John | 49.26002, -2.15893 | tower height 3 m | 4 |
| Gorey Pier Light | lighthouse | St Martin | 49.19680, -2.02225 | tower height 9 m | 4 |
| St Catherine's Breakwater Light | lighthouse | St Martin | 49.22223, -2.01047 | tower height 9 m | 4 |
| Demie de Pas Light | lighthouse (offshore beacon) | St Helier | 49.15010, -2.10235 | tower height 13 m | 1 |
| Greve d'Azette Lighthouse | leading-light tower | St Clement | 49.16931, -2.08481 | tower height 19 m | 2 |
| Mont Ube Lighthouse | leading-light tower | St Clement | 49.17158, -2.05992 | tower height 14 m | 2 |
| Grosnez Point Light | navigation light | St Ouen | 49.25832, -2.24691 | none verified | 4 |
| Jersey War Tunnels (Hohlgangsanlage 8) | WWII tunnel museum | St Lawrence | 49.21079, -2.15303 | 266 x 136 m (extent) | 4 |
| Battery Lothringen (Noirmont Point) | WWII coastal battery | St Brelade | 49.16871, -2.16795 | none verified | 4 |
| MP1 range-finding tower / command bunker (Noirmont) | WWII observation tower | St Brelade | 49.16658, -2.16994 | tower height 16 m | 3 |
| MP2 'Radio Tower' (La Corbiere) **(hero 10)** | WWII observation tower | St Brelade | 49.17991, -2.23957 | tower height 17.8 m | 4 |
| MP3 range-finding tower (Les Landes) | WWII observation tower | St Ouen | 49.25211, -2.25267 | 19 x 11 m (footprint) | 4 |
| Battery Moltke (Les Landes) | WWII coastal battery | St Ouen | 49.24551, -2.24765 | none verified | 4 |
| Channel Islands Military Museum bunker | WWII bunker museum | St Ouen | 49.22919, -2.23433 | none verified | 3 |
| St Ouen's Bay anti-tank sea wall (Pzm 2) | WWII sea wall | St Ouen | 49.22146, -2.22854 | none verified | 3 |
| St Helier Old Harbours (English and French Harbour) | harbour | St Helier | 49.17972, -2.11017 | 383 x 92 m (extent) | 4 |
| Albert Pier | harbour pier | St Helier | 49.17939, -2.11356 | 466 x 73 m (extent) | 4 |
| Victoria Pier | harbour pier | St Helier | 49.17546, -2.11245 | 296 x 51 m (extent) | 4 |
| Elizabeth Terminal and Elizabeth Harbour | ferry terminal | St Helier | 49.17955, -2.11679 | 95 x 66 m (footprint) | 2 |
| Elizabeth Marina | marina | St Helier | 49.18178, -2.11730 | 482 x 275 m (extent) | 4 |
| St Aubin Harbour | harbour | St Brelade | 49.18668, -2.16896 | none verified | 3 |
| Gorey Harbour | harbour | St Martin | 49.19857, -2.02100 | 283 x 73 m (extent) | 4 |
| Rozel Harbour | harbour | St Martin | 49.23778, -2.04083 | none verified | 4 |
| Bouley Bay and pier | harbour / bay | Trinity | 49.23882, -2.08147 | none verified | 4 |
| Bonne Nuit Harbour | harbour / bay | St John | 49.25193, -2.12028 | none verified | 3 |
| Greve de Lecq bay | bay / beach | St Ouen | 49.24955, -2.20171 | none verified | 4 |
| Greve de Lecq Barracks | historic barracks | St Mary | 49.24597, -2.19920 | none verified | 4 |
| La Rocque Harbour | harbour | Grouville | 49.16389, -2.03135 | none verified | 4 |
| St Catherine's Breakwater **(hero 15)** | breakwater | St Martin | 49.22212, -2.01066 | length 805 m | 4 |
| Royal Square and statue of George II **(hero 11)** | town square | St Helier | 49.18382, -2.10563 | 96 x 45 m (extent) | 3 |
| States Building and Royal Court **(hero 11)** | government building | St Helier | 49.18359, -2.10552 | 82 x 22 m (footprint) | 4 |
| Liberation Square and Liberation sculpture | square / sculpture | St Helier | 49.18276, -2.10915 | sculpture height 5.18 m | 4 |
| Pomme d'Or Hotel | hotel | St Helier | 49.18300, -2.10831 | 61 x 52 m (footprint) | 4 |
| Central Market **(hero 14)** | market hall | St Helier | 49.18492, -2.10426 | 98 x 45 m (footprint) | 4 |
| Jersey Museum and Art Gallery | museum | St Helier | 49.18244, -2.10705 | 65 x 37 m (extent) | 3 |
| Jersey Maritime Museum | museum | St Helier | 49.18158, -2.10978 | none verified | 4 |
| Steam Clock (Ariadne) | public clock sculpture | St Helier | 49.18163, -2.10902 | none verified | 3 |
| Jersey Opera House | theatre | St Helier | 49.18652, -2.11267 | 42 x 26 m (footprint) | 4 |
| Howard Davis Park | public park | St Saviour | 49.18004, -2.09715 | 295 x 166 m (extent) | 4 |
| Victoria College | school | St Helier | 49.18564, -2.09640 | none verified | 4 |
| Jersey General Hospital | hospital | St Helier | 49.18739, -2.11187 | modern block height 39.6 m | 4 |
| St Helier Town Hall | civic building | St Helier | 49.18590, -2.10988 | 43 x 25 m (footprint) | 3 |
| Jersey Cenotaph | war memorial | St Helier | 49.18652, -2.10986 | 3 x 3 m (footprint) | 4 |
| International Finance Centre (IFC 1, 5, 6) | office buildings | St Helier | 49.18422, -2.11182 | 42 x 29 m (footprint) | 4 |
| Radisson Blu Waterfront Hotel | hotel | St Helier | 49.18401, -2.11657 | 91 x 63 m (footprint) | 2 |
| Horizon residential blocks (Waterfront) | residential towers | St Helier | 49.18230, -2.11560 | block c height 36.5 m | 3 |
| Liberty Wharf | shopping centre | St Helier | 49.18299, -2.10931 | none verified | 3 |
| Havre des Pas Bathing Pool | seawater lido | St Helier | 49.17603, -2.10004 | 122 x 113 m (footprint) | 4 |
| La Collette power station chimney | industrial chimney | St Helier | 49.17474, -2.10866 | height 106 m | 4 |
| La Collette Energy Recovery Facility | energy-from-waste plant | St Helier | 49.17303, -2.10827 | building height 37 m | 4 |
| St Helier Tunnel (under Fort Regent) | road tunnel | St Helier | 49.18107, -2.10583 | height 6.7 m | 4 |
| Victoria Avenue and promenade | seafront road | St Helier | 49.19102, -2.12291 | none verified | 3 |
| Millennium Town Park | public park | St Helier | 49.18763, -2.10082 | 222 x 84 m (extent) | 4 |
| People's Park | public park | St Helier | 49.18924, -2.11564 | 194 x 183 m (extent) | 4 |
| Springfield Stadium | stadium | St Helier | 49.19167, -2.10008 | 34 x 28 m (footprint) | 4 |
| Cyril Le Marquand House and Union Street offices | office building | St Helier | 49.18684, -2.10928 | height 31.9 m | 4 |
| Town Church (Parish Church of St Helier) **(hero 12)** | church | St Helier | 49.18349, -2.10669 | 40 x 24 m (footprint) | 4 |
| St Brelade's Church **(hero 13)** | church | St Brelade | 49.18403, -2.20286 | 32 x 17 m (footprint) | 4 |
| Fishermen's Chapel **(hero 13)** | church | St Brelade | 49.18391, -2.20263 | 15 x 7 m (footprint) | 4 |
| St Clement's Parish Church | church | St Clement | 49.17376, -2.05659 | 30 x 16 m (footprint) | 4 |
| Grouville Parish Church | church | Grouville | 49.18380, -2.05020 | 33 x 18 m (footprint) | 4 |
| St John's Parish Church | church | St John | 49.24605, -2.13895 | 36 x 26 m (footprint) | 4 |
| St Lawrence Parish Church | church | St Lawrence | 49.21455, -2.14151 | 38 x 18 m (footprint) | 4 |
| St Martin's Parish Church | church | St Martin | 49.21840, -2.05102 | 39 x 16 m (footprint) | 4 |
| St Mary's Parish Church | church | St Mary | 49.23495, -2.17365 | 33 x 13 m (footprint) | 4 |
| St Ouen's Parish Church | church | St Ouen | 49.22546, -2.20696 | 33 x 18 m (footprint) | 4 |
| St Peter's Parish Church | church | St Peter | 49.21239, -2.18376 | spire height 36.5 m | 4 |
| St Saviour's Parish Church | church | St Saviour | 49.19531, -2.09163 | 39 x 19 m (footprint) | 4 |
| Trinity Parish Church | church | Trinity | 49.23381, -2.09163 | 40 x 17 m (footprint) | 4 |
| St Matthew's (Glass) Church | church | St Lawrence | 49.19826, -2.14244 | 32 x 16 m (footprint) | 4 |
| St Thomas' Church | church | St Helier | 49.18879, -2.10564 | tower and spire total height 59.7 m | 4 |
| Samares Manor | manor house | St Clement | 49.17427, -2.07694 | 38 x 29 m (footprint) | 4 |
| St Ouen's Manor | manor house | St Ouen | 49.22566, -2.19877 | 60 x 36 m (footprint) | 3 |
| Trinity Manor | manor house | Trinity | 49.22706, -2.10204 | none verified | 0 |
| Rozel Manor | manor house | St Martin | 49.22654, -2.04229 | 51 x 21 m (footprint) | 0 |
| Longueville Manor | manor house / hotel | St Saviour | 49.18407, -2.07946 | none verified | 0 |
| La Hougue Bie (mound and chapels) **(hero 9)** | prehistoric passage grave + chapels | Grouville | 49.20045, -2.06416 | mound height 12.2 m | 4 |
| La Pouquelaye de Faldouet | prehistoric monument | St Martin | 49.20297, -2.02684 | none verified | 4 |
| Les Monts Grantez dolmen | prehistoric monument | St Ouen | 49.23122, -2.22327 | none verified | 4 |
| Le Couperon dolmen | prehistoric monument | St Martin | 49.23434, -2.03520 | none verified | 4 |
| La Sergente dolmen | prehistoric monument | St Brelade | 49.18612, -2.23192 | none verified | 2 |
| La Cotte de St Brelade | prehistoric monument | St Brelade | 49.17550, -2.18821 | none verified | 4 |
| Le Pinacle | prehistoric monument | St Ouen | 49.24757, -2.25267 | none verified | 4 |
| Les Blanches Banques dunes | dune system | St Brelade | 49.19722, -2.21111 | none verified | 3 |
| St Ouen's Pond (La Mare au Seigneur) | pond / wetland | St Peter | 49.21625, -2.22290 | 307 x 224 m (extent) | 0 |
| Plemont headland and bay | headland / beach | St Ouen | 49.26105, -2.22690 | none verified | 4 |
| Devil's Hole | sea cave / blowhole | St Mary | 49.25157, -2.17305 | none verified | 4 |
| Sorel Point | headland | St John | 49.25973, -2.15864 | none verified | 4 |
| Ronez Quarry | working quarry | St John | 49.25833, -2.15285 | 603 x 494 m (extent) | 4 |
| St Catherine's Woods | woodland valley | St Martin | 49.21737, -2.03125 | none verified | 0 |
| Les Platons (highest point) | hill / masts | Trinity | 49.24809, -2.10509 | none verified | 3 |
| Fremont Point transmitting station | broadcast mast | St John | 49.25150, -2.13114 | height 139 m | 3 |
| Beauport | bay | St Brelade | 49.17794, -2.20743 | none verified | 4 |
| Portelet Bay and Ile au Guerdain | bay / tidal island | St Brelade | 49.16836, -2.17862 | none verified | 4 |
| St Brelade's Bay | bay / beach | St Brelade | 49.18204, -2.19685 | none verified | 3 |
| Ouaisne Bay | bay / common | St Brelade | 49.17888, -2.18845 | none verified | 4 |
| Noirmont Point | headland | St Brelade | 49.16718, -2.16932 | none verified | 4 |
| Green Island (La Motte) | tidal island / beach | St Clement | 49.16055, -2.07722 | none verified | 4 |
| Le Braye (St Ouen's Bay slipway) | beach access | St Brelade | 49.19899, -2.22720 | none verified | 4 |
| L'Etacq | coastal hamlet | St Ouen | 49.24151, -2.24874 | none verified | 4 |
| Les Landes Racecourse | racecourse / heath | St Ouen | 49.24500, -2.24300 | none verified | 2 |
| Queen's Valley Reservoir | reservoir | Grouville | 49.19688, -2.04499 | dam max height 24 m | 4 |
| Val de la Mare Reservoir and dam | reservoir / dam | St Ouen | 49.21632, -2.20515 | dam max height 32.8 m | 4 |
| Grands Vaux Reservoir | reservoir | St Helier | 49.20478, -2.08666 | 457 x 165 m (extent) | 4 |
| Handois Reservoir | reservoir | St Lawrence | 49.23236, -2.13179 | 376 x 145 m (extent) | 3 |
| Jersey Airport runway 08/26 | airport | St Peter | 49.20794, -2.19551 | runway length 1706 m | 4 |
| Jersey Airport terminal | airport terminal | St Peter | 49.20597, -2.19560 | 105 x 63 m (extent) | 3 |
| Jersey Airport control tower | ATC tower | St Peter | 49.20437, -2.19325 | height 39.2 m | 2 |
| Jersey Zoo and Les Augres Manor | zoo / manor | Trinity | 49.22875, -2.07460 | 45 x 26 m (extent) | 4 |
| Hamptonne Country Life Museum | farm museum | St Lawrence | 49.22416, -2.13475 | 223 x 98 m (extent) | 4 |
| Le Moulin de Quetivel | watermill | St Peter | 49.20867, -2.16142 | none verified | 2 |
| La Mare Wine Estate | vineyard | St Mary | 49.24585, -2.16759 | 216 x 108 m (footprint) | 3 |
| Jersey Lavender farm | farm attraction | St Brelade | 49.19152, -2.19254 | 488 x 214 m (extent) | 4 |
| Royal Jersey Golf Club | golf course | Grouville | 49.18898, -2.03549 | 1309 x 501 m (extent) | 4 |
| La Moye Golf Club | golf course | St Brelade | 49.19180, -2.21760 | 64 x 25 m (extent) | 4 |
| Les Quennevais | village / school | St Brelade | 49.19649, -2.19811 | none verified | 4 |
| Gorey village | village | St Martin | 49.19944, -2.01944 | none verified | 4 |
| St Aubin village | village | St Brelade | 49.18740, -2.17040 | none verified | 4 |
| Jersey Dairy (Howard Davis Farm) | dairy | Trinity | 49.23230, -2.09544 | 81 x 53 m (footprint) | 1 |
| Railway Walk (St Aubin to La Corbiere) | greenway | St Brelade | 49.18752, -2.17216 | none verified | 3 |

## Gaps

- **Fewer than 2 photos:** `first-tower`, `demie-de-pas-light`, `trinity-manor`, `rozel-manor`, `longueville-manor`, `st-ouens-pond`, `st-catherines-woods`, `jersey-dairy`. Commons and Geograph title searches found nothing better.
- **Position not verified:** `bouley-bay-harbour`, `horizon-waterfront`, `les-landes-racecourse`.
- **Positions that differ by more than 150 m between sources** (check against imagery): `elizabeth-castle`, `hermitage-of-st-helier`, `battery-lothringen`, `battery-moltke`, `st-helier-old-harbour`, `albert-pier`, `bouley-bay-harbour`, `greve-de-lecq`, `la-rocque-harbour`, `victoria-avenue`, `sorel-point`, `noirmont-point`.
- **Church towers and spires:** only St Thomas' and St Peter's have a sourced height.
- **Castles:** no sourced wall or keep heights for Mont Orgueil, Elizabeth Castle, St Aubin's Fort or Grosnez gatehouse.
- **Other:** MP3 tower height, Les Platons mast heights, anti-tank wall section, Elizabeth Castle breakwater length, pier widths and deck heights.

## Rebuilding

Scripts are in [scripts/](scripts/): `spec1.py` to `spec3.py` hold the entries; run `build.py`, then `report.py`.
