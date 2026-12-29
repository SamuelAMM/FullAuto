"""Reads JSON that a person typed, forgiving the slips that are easy to make:

  "Advance": "6""        an inch mark (or any quote) inside a string
  "text": "a \\* star"    a backslash that is not a JSON escape
  } {                    a forgotten comma between two blocks
  [1, 2,]                a comma after the last item

Correct JSON is parsed as is. Otherwise those slips are repaired and the
result is parsed; if that still fails, the error for the original text is raised.
"""
import json
import re

# What may follow a quote that really ends a string.
AFTER_STRING = re.compile(
    r"""\s*(?:
        [}\]]                                              # end of object or list
      | $                                                  # end of file
      | ,\s*(?: ["{\[}\]] | (?:true|false|null)\s*[,}\]]     # next item
              | -?\d+(?:\.\d+)?\s*[,}\]] )
      | :\s*(?: ["{\[] | (?:true|false|null)(?:\s*[,}\]]|\s+")        # value after a key
              | -?\d+(?:\.\d+)?(?:\s*[,}\]]|\s+") )
    ) | \s+" """,                                          # forgotten comma: a real error
    re.VERBOSE,
)
NEXT_BLOCK = re.compile(r'\s*[{\["]')
CLOSING = re.compile(r"\s*[}\]]")
ESCAPE = re.compile(r'\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})')


def repair(text):
    out = []
    in_string = False
    i = 0
    while i < len(text):
        char = text[i]
        if in_string and char == "\\":
            escape = ESCAPE.match(text, i)
            out.append(escape.group() if escape else "\\\\")
            i += len(escape.group()) if escape else 1
            continue
        if char == '"':
            if not in_string:
                in_string = True
            elif AFTER_STRING.match(text, i + 1):
                in_string = False
            else:
                char = '\\"'
        elif not in_string:
            if char in "}]" and NEXT_BLOCK.match(text, i + 1):
                char += ","
            elif char == "," and CLOSING.match(text, i + 1):
                char = ""
        out.append(char)
        i += 1
    return "".join(out)


def loads(text):
    try:
        return json.loads(text)
    except json.JSONDecodeError as original:
        try:
            return json.loads(repair(text))
        except json.JSONDecodeError:
            raise original from None
