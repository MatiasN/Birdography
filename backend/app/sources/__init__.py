"""Where facts about birds in the wild come from (plan 0016 §5). Each source is one file."""


class SourceError(Exception):
    """The source can't answer; the message says why, for the user."""
