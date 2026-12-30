import json, re, sys
from datetime import datetime
from pathlib import Path
import openpyxl

DEFAULT_SRC = Path.home() / "Desktop" / "протокол испытаний смесителя.xlsx"
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "seed.json"
TZ = "Europe/Moscow"

def parse_number(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(",", ".").replace(" ", "")
    try:
        return float(text)
    except ValueError:
        return None

def parse_operating(value):
    text = str(value or "").strip().lower()
    m = re.match(r"(\d+)\s*ч[-\s]*(\d+)\s*м", text)
    if not m:
        raise ValueError(f"Bad operating time: {value!r}")
    return int(m.group(1)), int(m.group(2))

def parse_current(value):
    if isinstance(value, (int, float)):
        v = float(value)
        return v, v
    text = str(value).strip().replace(",", ".")
    parts = re.split(r"\s*[-–—]\s*", text)
    if len(parts) == 1:
        v = float(parts[0])
        return v, v
    a, b = float(parts[0]), float(parts[1])
    return (a, b) if a <= b else (b, a)

def parse_time(value):
    if isinstance(value, datetime):
        return value.strftime("%H:%M")
    from datetime import time
    if isinstance(value, time):
        return value.strftime("%H:%M")
    m = re.match(r"(\d{1,2})[-:](\d{2})", str(value).strip())
    if not m:
        raise ValueError(f"Bad time: {value!r}")
    return f"{int(m.group(1)):02d}:{m.group(2)}"

wb = openpyxl.load_workbook(SRC, data_only=True)
protocols = []
for idx, ws in enumerate(wb.worksheets, start=1):
    sheet = ws.title
    dd, mm, yy = [int(x) for x in sheet.split(".")]
    date_str = f"20{yy:02d}-{mm:02d}-{dd:02d}"
    number = int(ws["B4"].value)
    serial = str(ws["B5"].value or "1")
    measurements = []
    for col in range(2, 12):  # B..K
        raw_time = ws.cell(row=10, column=col).value
        if raw_time is None or (isinstance(raw_time, str) and raw_time.strip() in ("", "__:__")):
            continue
        time_str = parse_time(raw_time)
        op_h, op_m = parse_operating(ws.cell(row=11, column=col).value)
        temperatures = {
            "ambient": parse_number(ws.cell(row=12, column=col).value),
            "gearboxHousing": parse_number(ws.cell(row=13, column=col).value),
            "gearboxBearing1": parse_number(ws.cell(row=14, column=col).value),
            "gearboxBearing2": parse_number(ws.cell(row=15, column=col).value),
            "gearboxBearing3": parse_number(ws.cell(row=16, column=col).value),
            "gearboxBearing4": parse_number(ws.cell(row=17, column=col).value),
            "gearboxBearing5": parse_number(ws.cell(row=18, column=col).value),
            "shaftSupport1": parse_number(ws.cell(row=19, column=col).value),
            "shaftSupport2": parse_number(ws.cell(row=20, column=col).value),
            "shaftSupport3": parse_number(ws.cell(row=21, column=col).value),
            "shaftSupport4": parse_number(ws.cell(row=22, column=col).value),
            "engine": parse_number(ws.cell(row=23, column=col).value),
        }
        cmin, cmax = parse_current(ws.cell(row=24, column=col).value)
        pressures = [parse_number(ws.cell(row=r, column=col).value) or 0.0 for r in range(25, 29)]
        measurements.append({
            "id": f"imp-{dd:02d}{mm:02d}{yy:02d}-m{len(measurements)+1}",
            "time": time_str,
            "operatingHours": op_h,
            "operatingMinutes": op_m,
            "temperatures": temperatures,
            "current": {"min": cmin, "max": cmax},
            "pressures": pressures,
            "note": "",
            "createdAt": f"{date_str}T{time_str}:00",
        })
    failures = []
    for row in range(35, 40):
        desc = ws.cell(row=row, column=2).value
        if not desc:
            continue
        failures.append({
            "id": f"imp-{dd:02d}{mm:02d}{yy:02d}-f{len(failures)+1}",
            "time": parse_time(ws.cell(row=row, column=1).value),
            "description": str(desc).strip(),
            "cause": str(ws.cell(row=row, column=5).value or "").strip(),
            "actions": str(ws.cell(row=row, column=8).value or "").strip(),
        })
    protocols.append({
        "id": f"import-{date_str}-{number}",
        "number": number,
        "date": date_str,
        "mixerSerial": serial,
        "engineerId": None,
        "motor": {
            "model": "ELDIN A180S4У2",
            "powerKw": 22,
            "ratedCurrentA": 43,
            "idleCurrentA": 23,
        },
        "status": "completed",
        "lastEditedBy": None,
        "measurements": measurements,
        "failures": failures,
        "createdAt": f"{date_str}T08:00:00",
        "openedAt": None,
        "completedAt": None,
        "source": "import",
        "sheetName": sheet,
    })

OUT.write_text(json.dumps({"protocols": protocols, "thresholds": {
    "bearingWarn": 70, "bearingCrit": 85,
    "supportWarn": 70, "supportCrit": 85,
    "housingWarn": 70, "housingCrit": 85,
    "engineWarn": 70, "engineCrit": 85,
    "currentWarnPct": 105, "currentCritPct": 125
}}, ensure_ascii=False, indent=2), encoding="utf-8")
print("Wrote", OUT, "protocols:", len(protocols), "measurements:", sum(len(p["measurements"]) for p in protocols), "failures:", sum(len(p["failures"]) for p in protocols))
for p in protocols:
    print(p["date"], p["number"], len(p["measurements"]), [m["time"] for m in p["measurements"]], [len(m["pressures"]) for m in p["measurements"]][:1])
