from __future__ import annotations

from datetime import UTC, datetime, timedelta

from orbit_engine.models import TLERecord


def _tle_checksum(line: str) -> int:
    """Compute TLE line checksum (modulo 10 of digit sum, '-' counts as 1)."""
    total = 0
    for ch in line[:68]:
        if ch.isdigit():
            total += int(ch)
        elif ch == "-":
            total += 1
    return total % 10


def validate_tle(line1: str, line2: str) -> bool:
    """Validate TLE format: line numbers, length, checksums."""
    if len(line1) != 69 or len(line2) != 69:
        return False
    if line1[0] != "1" or line2[0] != "2":
        return False
    try:
        if _tle_checksum(line1) != int(line1[68]):
            return False
        return _tle_checksum(line2) == int(line2[68])
    except ValueError:
        return False


def _parse_epoch(line1: str) -> datetime:
    """Parse TLE epoch from line 1 columns 19-32 (0-indexed [18:32])."""
    year_str = line1[18:20]
    day_str = line1[20:32]

    year = int(year_str)
    # TLE convention: 57-99 = 1957-1999, 00-56 = 2000-2056
    year = year + 2000 if year < 57 else year + 1900

    day_of_year = float(day_str)
    epoch = datetime(year, 1, 1, tzinfo=UTC) + timedelta(days=day_of_year - 1)
    return epoch


def _parse_bstar(line1: str) -> float:
    """Parse BSTAR drag term from line 1 columns 54-61 (0-indexed [53:61]).

    TLE assumed-decimal-point format: a leading optional sign, a 5-digit
    mantissa with an implied leading "0.", then a 2-char signed exponent.
    Examples:
        " 11606-4" ->  0.11606e-4
        "-11606-4" -> -0.11606e-4
        "00000-0"  ->  0.0
    """
    s = line1[53:61].strip()
    if not s or s.lstrip("+-").startswith("00000"):
        return 0.0

    sign = 1.0
    if s[0] in "+-":
        sign = -1.0 if s[0] == "-" else 1.0
        s = s[1:]

    # Last two characters are the signed exponent; the rest is the mantissa.
    mantissa_str = s[:-2]
    exp_str = s[-2:]
    mantissa = float(f"0.{mantissa_str}")
    exponent = int(exp_str)
    return sign * mantissa * (10.0**exponent)


def parse_tle(name: str, line1: str, line2: str) -> TLERecord:
    """Parse a standard 3-line TLE into a TLERecord dataclass."""
    norad_id = int(line1[2:7].strip())
    epoch = _parse_epoch(line1)
    inclination = float(line2[8:16].strip())
    raan = float(line2[17:25].strip())
    eccentricity = float(f"0.{line2[26:33].strip()}")
    arg_perigee = float(line2[34:42].strip())
    mean_anomaly = float(line2[43:51].strip())
    mean_motion = float(line2[52:63].strip())
    bstar = _parse_bstar(line1)

    return TLERecord(
        norad_id=norad_id,
        name=name.strip(),
        line1=line1,
        line2=line2,
        epoch=epoch,
        mean_motion=mean_motion,
        eccentricity=eccentricity,
        inclination=inclination,
        raan=raan,
        arg_perigee=arg_perigee,
        mean_anomaly=mean_anomaly,
        bstar=bstar,
    )


def parse_tle_file(content: str) -> list[TLERecord]:
    """Parse a multi-TLE text file (CelesTrak 3-line format).

    Expects repeating groups of: name, line1, line2. Blank lines are skipped.
    Groups failing checksum validation are skipped.
    """
    lines = [line for line in content.strip().splitlines() if line.strip()]
    records: list[TLERecord] = []

    i = 0
    while i + 2 < len(lines):
        name = lines[i]
        line1 = lines[i + 1]
        line2 = lines[i + 2]

        if line1.startswith("1 ") and line2.startswith("2 "):
            if validate_tle(line1, line2):
                records.append(parse_tle(name, line1, line2))
            i += 3
        else:
            i += 1  # skip malformed, try next line

    return records
