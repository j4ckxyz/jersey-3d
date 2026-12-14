"""The material library: which CC0 texture set each named material uses, and how big it is.

Every surface in the world - terrain, roads, walls, roofs - picks its look from this one table,
which is what keeps new content consistent with the old. `size` is the real-world edge length
(m) of one texture repeat; `tint` (optional, linear RGB multiplier) nudges a scan towards what
is seen in Jersey (e.g. the pink-grey of the local granite).
"""
from __future__ import annotations

# name: {source, id, size (m), [tint], [group]}
MATERIALS: dict[str, dict] = {
    # --- ground ---------------------------------------------------------------------------
    "grass_pasture": {"source": "polyhaven", "id": "grass_ground", "size": 2.5, "group": "ground"},
    "grass_meadow": {"source": "polyhaven", "id": "sparse_grass", "size": 2.0, "group": "ground"},
    "grass_dry": {"source": "polyhaven", "id": "withered_grass", "size": 2.0, "group": "ground"},
    "grass_leafy": {"source": "polyhaven", "id": "leafy_grass", "size": 2.0, "group": "ground"},
    "forest_floor": {"source": "polyhaven", "id": "forrest_ground_01", "size": 2.0, "group": "ground"},
    "soil": {"source": "polyhaven", "id": "farm_soil", "size": 2.0, "group": "ground"},
    "dirt": {"source": "polyhaven", "id": "dirt_floor", "size": 2.1, "group": "ground"},
    "mud": {"source": "polyhaven", "id": "brown_mud_02", "size": 1.3, "group": "ground"},
    "gravel": {"source": "polyhaven", "id": "bicolour_gravel", "size": 1.9, "group": "ground"},
    "heath": {"source": "ambientcg", "id": "Ground037", "size": 2.1, "group": "ground"},
    "sand_dry": {"source": "ambientcg", "id": "Ground093C", "size": 2.0, "group": "ground"},
    "sand_wet": {"source": "polyhaven", "id": "damp_sand", "size": 2.0, "group": "ground"},
    "sand_flat": {"source": "polyhaven", "id": "coast_sand_04", "size": 3.9, "group": "ground"},
    "shingle": {"source": "polyhaven", "id": "clean_pebbles", "size": 2.0, "group": "ground"},
    "rock_granite": {"source": "ambientcg", "id": "Rock024", "size": 3.0, "group": "ground"},
    "rock_cliff": {"source": "ambientcg", "id": "Rock022", "size": 4.0, "group": "ground"},
    "rock_coast": {"source": "polyhaven", "id": "coast_land_rocks_01", "size": 20.0, "group": "ground"},
    "asphalt": {"source": "ambientcg", "id": "Asphalt033", "size": 2.5, "group": "ground"},
    "concrete": {"source": "polyhaven", "id": "concrete_floor_worn_001", "size": 3.0, "group": "ground"},
    "paving": {"source": "polyhaven", "id": "concrete_pavers_03", "size": 2.0, "group": "ground"},
    "setts": {"source": "polyhaven", "id": "cobblestone_floor_01", "size": 1.0, "group": "ground"},
    # downloaded but not in use (kept as candidates): polyhaven farm_furrows, asphalt_floor, concrete_floor_01; ambientcg Rock063
    # --- walls ----------------------------------------------------------------------------
    "wall_granite_rubble": {"source": "ambientcg", "id": "Bricks089", "size": 2.2, "group": "wall"},
    "wall_granite_coursed": {"source": "ambientcg", "id": "Bricks094", "size": 1.8, "group": "wall"},
    "wall_ashlar": {"source": "polyhaven", "id": "castle_brick_02_white", "size": 2.5, "group": "wall"},
    "wall_render": {"source": "ambientcg", "id": "PaintedPlaster017", "size": 2.0, "group": "wall"},
    "wall_roughcast": {"source": "ambientcg", "id": "Plaster007", "size": 2.0, "group": "wall"},
    "wall_brick": {"source": "polyhaven", "id": "brick_wall_003", "size": 4.0, "group": "wall"},
    # --- roofs ----------------------------------------------------------------------------
    "roof_slate": {"source": "ambientcg", "id": "RoofingTiles003", "size": 2.4, "group": "roof"},
    "roof_pantile": {"source": "polyhaven", "id": "clay_roof_tiles_02", "size": 2.5, "group": "roof"},
    "roof_concrete_tile": {"source": "ambientcg", "id": "RoofingTiles006", "size": 3.2, "group": "roof"},
    "roof_corrugated": {"source": "polyhaven", "id": "corrugated_iron_02", "size": 2.7, "group": "roof"},
    # --- misc -----------------------------------------------------------------------------
    "wood_planks": {"source": "polyhaven", "id": "brown_planks_05", "size": 1.0, "group": "misc"},
    "metal_painted": {"source": "ambientcg", "id": "PaintedMetal005", "size": 1.0, "group": "misc"},
    "metal_rust": {"source": "ambientcg", "id": "Rust003", "size": 1.0, "group": "misc"},
    "bark": {"source": "polyhaven", "id": "bark_brown_02", "size": 1.0, "group": "misc"},
}
