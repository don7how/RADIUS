"""Canonical class definitions for the CIS construction dataset.

The detector receives YOLO rows with the class id in position 5.  Keeping the
mapping in one module prevents the runtime safety rules from depending on the
class order of the old 11-class construction model.
"""
from __future__ import annotations

from typing import Final

CIS_CLASS_NAMES: Final[tuple[str, ...]] = (
    'PC',
    'PC-truck',
    'dozer',
    'dump-truck',
    'excavator',
    'mixer',
    'people-helmet',
    'people-no-helmet',
    'roller',
    'wheel-loader',
)

CIS_CLASS_CODES: Final[tuple[str, ...]] = (
    'pc',
    'pc_truck',
    'dozer',
    'dump_truck',
    'excavator',
    'mixer',
    'people_helmet',
    'people_no_helmet',
    'roller',
    'wheel_loader',
)

CIS_CLASS_IDS: Final[dict[str, int]] = {
    name: index for index, name in enumerate(CIS_CLASS_NAMES)
}

CIS_CODE_BY_NAME: Final[dict[str, str]] = dict(
    zip(CIS_CLASS_NAMES, CIS_CLASS_CODES),
)

# Both person categories are treated as people for proximity checks.  The
# no-helmet category also feeds the PPE warning.
PERSON_CLASS_IDS: Final[frozenset[int]] = frozenset({6, 7})
NO_HELMET_CLASS_ID: Final[int] = 7

# PC is a static construction object.  It is included in the machinery side
# of proximity warnings, while the truck-like classes use the vehicle side.
MACHINERY_CLASS_IDS: Final[frozenset[int]] = frozenset({0, 2, 4, 8, 9})
VEHICLE_CLASS_IDS: Final[frozenset[int]] = frozenset({1, 3, 5})
HAZARD_CLASS_IDS: Final[frozenset[int]] = (
    MACHINERY_CLASS_IDS | VEHICLE_CLASS_IDS
)


def is_cis_model_names(names: dict[int, str]) -> bool:
    """Return whether a YOLO names mapping is exactly the CIS mapping."""
    return tuple(names[index] for index in sorted(names)) == CIS_CLASS_NAMES
