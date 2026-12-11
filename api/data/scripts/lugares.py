# Lugares de la CDMX para "vida cerca", desde Overture Maps (places, licencia CDLA-Permissive-2.0).
# Uso: python3 lugares.py <release, p. ej. 2026-11-18.0> <salida.json>
# Necesita pyarrow; lee solo los grupos de filas del recuadro de la CDMX directo de S3.
import json, sys
import pyarrow.dataset as ds, pyarrow.fs as fs

release, out = sys.argv[1], sys.argv[2]
X0, Y0, X1, Y1 = -99.365, 19.048, -98.94, 19.593
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")
d = ds.dataset(f"overturemaps-us-west-2/release/{release}/theme=places/type=place/", filesystem=s3, format="parquet")
f = (ds.field("bbox", "xmin") >= X0) & (ds.field("bbox", "xmax") <= X1) & (ds.field("bbox", "ymin") >= Y0) & (ds.field("bbox", "ymax") <= Y1)
cols = {"name": ds.field("names", "primary"), "cat": ds.field("taxonomy", "primary"), "basic": ds.field("basic_category"),
        "x": ds.field("bbox", "xmin"), "y": ds.field("bbox", "ymin"), "conf": ds.field("confidence"), "status": ds.field("operating_status")}
rows = d.to_table(columns=cols, filter=f).to_pylist()

# Mismo orden que POI_CATEGORIES en shared: shop, mall, transit, park, pharmacy, hospital, school, gym, pet, food.
CATS = ["shop", "mall", "transit", "park", "pharmacy", "hospital", "school", "gym", "pet", "food"]
BY_TAXONOMY = {
    "grocery_store": "shop", "supermarket": "shop", "convenience_store": "shop",
    "shopping_mall": "mall", "shopping_center": "mall",
    "metro_station": "transit", "bus_station": "transit", "train_station": "transit", "light_rail_station": "transit",
    "park": "park",
    "pharmacy": "pharmacy",
    "hospital": "hospital",
    "school": "school", "elementary_school": "school", "preschool": "school", "middle_school": "school", "high_school": "school",
    "private_school": "school", "public_school": "school", "day_care_preschool": "school",
    "gym": "gym", "sport_or_fitness_facility": "gym",
    "veterinarian": "pet", "pet_store": "pet", "animal_or_pet_service": "pet",
    "restaurant": "food", "cafe": "food", "coffee_shop": "food", "fast_food_restaurant": "food", "casual_eatery": "food",
}
BY_BASIC = {"public_transit_facility_or_service": "transit", "pharmacy_and_drug_store": "pharmacy", "gym": "gym",
            "animal_and_pet_store": "pet", "convenience_store": "shop"}
# Comida hay de sobra: solo la más confiable, para que el archivo no crezca.
MIN_CONF = {"food": 0.9}

places = []
for r in rows:
    if not r["name"] or (r["status"] and r["status"] != "open"):
        continue
    cat = BY_TAXONOMY.get(r["cat"]) or BY_BASIC.get(r["basic"])
    if not cat or (r["conf"] or 0) < MIN_CONF.get(cat, 0.5):
        continue
    places.append([round(r["y"], 5), round(r["x"], 5), CATS.index(cat), r["name"][:60]])
places.sort()
json.dump({"fuente": f"Overture Maps Foundation, places {release} (CDLA-Permissive-2.0)", "categorias": CATS, "lugares": places},
          open(out, "w"), ensure_ascii=False, separators=(",", ":"))
from collections import Counter
print(len(places), Counter(CATS[p[2]] for p in places), file=sys.stderr)
