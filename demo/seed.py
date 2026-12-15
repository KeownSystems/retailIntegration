"""Read the approved tables once and send each vendor only its own data."""

import json
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
rows = [
    [s.strip() for s in line.split("|")[1:-1]]
    for line in (root / "docs/seed-data.md").read_text().splitlines()
    if line.startswith("|")
]
locations, products, inventory, destinations, stock = [], [], [], [], []
for number, name, dest, *policy in rows[2:6]:
    if number != "000":
        street = f"{int(number)} Demo Way"
        locations.append(
            {
                "locationNumber": number,
                "locationName": name,
                "address": {
                    "street": street,
                    "city": "Example",
                    "state": "AR",
                    "zip": "00000",
                },
            }
        )
        destinations.append({"code": dest, "name": name, "street": street})
    for category, sku, code, family, color, cost, price, *balances in [
        r for r in rows[8:] if len(r) == 11
    ]:
        index = ["Sunglasses", "Hats", "Necklaces"].index(category)
        target, point = map(int, policy[index].split("/"))
        qty = int(balances[int(number) - 1])
        if number == "000":
            stock.append(
                {
                    "code": code,
                    "description": f"{family} {color}",
                    "cost": int(cost),
                    "price": int(price.replace(".", "")),
                    "qty": qty,
                    "target": target,
                    "point": point,
                }
            )
            continue
        if number == "001":
            products.append(
                {
                    "sku": sku,
                    "productFamily": family,
                    "name": family,
                    "category": category,
                    "brand": "Sunny Hut",
                    "color": color,
                    "retailPrice": price,
                }
            )
        item = {
            "locationNumber": number,
            "sku": sku,
            "quantityOnHand": qty,
            "reorderPoint": point,
            "targetStock": target,
        }
        if (number, sku) == ("003", "103"):
            item.update(
                replenishmentEnabled=False, deactivationReason="Insufficient sales"
            )
        inventory.append(item)

totals = [
    sum(i["quantityOnHand"] for i in inventory if i["locationNumber"] == n)
    for n in ("001", "002", "003")
] + [sum(i["qty"] for i in stock)]
if totals != [256, 236, 253, 3155] or list(map(len, [products, inventory, stock])) != [
    36,
    108,
    36,
]:
    raise ValueError(f"Unexpected seed table: {totals}")
retail = json.dumps(
    {"locations": locations, "products": products, "inventory": inventory}
)
sql = (root / "demo/seed.sql").read_text()
for token, data in [("STOCK", stock), ("DESTINATIONS", destinations)]:
    sql = sql.replace("@" + token + "@", json.dumps(data).replace("'", "''"))

if __name__ == "__main__":
    if sys.argv[1:] not in (["--reset-demo"], ["--reset-retail"]):
        sys.exit("Use python3 demo/seed.py --reset-demo to replace the Sunny Hut demo.")

    compose = ["docker", "compose"]
    if sys.argv[1] == "--reset-demo":
        subprocess.run(
            compose
            + [
                "exec",
                "-T",
                "warehouse-db",
                "sh",
                "-c",
                'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
            ],
            cwd=root,
            input=sql,
            text=True,
            check=True,
        )
        print("Warehouse opening units:", totals[3], flush=True)

    subprocess.run(
        compose + ["run", "--rm", "--no-deps", "--build", "-T", "retail-seed"],
        cwd=root,
        input=retail,
        text=True,
        check=True,
    )
    print("Kiosk opening units (001, 002, 003):", totals[:3])
