# Import from the submodules directly: launchpads.catalog for the directory,
# launchpads.service for on-chain attribution (not wired up yet).


from launchpads.service import (
    LaunchpadAttributionService,
)

__all__ = [
    "LaunchpadAttributionService",
]