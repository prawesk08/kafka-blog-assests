#!/usr/bin/env python3
"""Rank-preserving compaction of the :not(#id) specificity chains in kafka-collections.css.

Every selector keeps the same ORDER of specificity relative to every other selector; only the
number of throw-away :not(#xN) terms shrinks. Selectors with <= KEEP ids are left untouched so they
keep their exact relation to rules in other files (other files use at most 14 stacked ids).

usage: compact_specificity.py in.css out.css
"""
import re, sys, json

KEEP = 20
CAP = 255   # browsers saturate the id count of a selector at 255 (measured: 255 > 254, 256 == 255)
ID_RE = re.compile(r'#[A-Za-z_\-][\w\-]*')
NOT_RE = re.compile(r':not\(#[A-Za-z_\-][\w\-]*\)')


def split_top(sel):
    """split a selector list on top-level commas; comments and strings are ignored while scanning"""
    m = mask(sel)                      # same length as sel, comments/strings blanked
    parts, depth, last = [], 0, 0
    for i, ch in enumerate(m):
        if ch in '([': depth += 1
        elif ch in ')]': depth -= 1
        elif ch == ',' and depth == 0:
            parts.append(sel[last:i]); last = i + 1
    parts.append(sel[last:])
    return parts


def strip_strings(s):
    return re.sub(r'"[^"]*"|\'[^\']*\'', '""', s)


def walk(css):
    """yield ('sel', start, end) for each style-rule prelude (text before '{')."""
    i, n = 0, len(css)
    start = 0
    stack = []  # True when the block is a style rule (declarations), False for at-rule containers
    while i < n:
        c = css[i]
        if css.startswith('/*', i):
            j = css.find('*/', i + 2); i = n if j < 0 else j + 2
            continue
        if c in '"\'':
            j = i + 1
            while j < n and css[j] != c:
                j += 2 if css[j] == '\\' else 1
            i = j + 1
            continue
        if c == '{':
            prelude = css[start:i]
            stripped = re.sub(r'/\*.*?\*/', '', prelude, flags=re.S).strip()
            is_at = stripped.startswith('@')
            in_decl = bool(stack) and stack[-1] == 'decl'
            if not is_at and not in_decl:
                yield (start, i)
                stack.append('decl')
            else:
                stack.append('decl' if in_decl else 'at')
            start = i + 1
        elif c == '}':
            if stack: stack.pop()
            start = i + 1
        elif c == ';' and not (stack and stack[-1] == 'decl'):
            start = i + 1
        i += 1


def mask(part):
    # blank out comments (same length, so positions line up) and strings
    part = re.sub(r'/\*.*?\*/', lambda m: ' ' * len(m.group(0)), part, flags=re.S)
    return re.sub(r'"[^"]*"|\'[^\']*\'', lambda m: '"' + ' ' * (len(m.group(0)) - 2) + '"', part)


def totals_of(part):
    return len(ID_RE.findall(mask(part)))


def main(src, dst):
    css = open(src, encoding='utf8').read()
    spans = list(walk(css))
    # pass 1: collect distinct totals
    seen = set()
    for a, b in spans:
        for p in split_top(css[a:b]):
            seen.add(min(totals_of(p), CAP))
    big = sorted(t for t in seen if t > KEEP)
    f = {t: t for t in seen if t <= KEEP}
    for r, t in enumerate(big, 1):
        f[t] = KEEP + r
    # pass 2: rewrite
    out, pos, removed = [], 0, 0
    for a, b in spans:
        out.append(css[pos:a])
        parts = split_top(css[a:b])
        newparts = []
        for p in parts:
            T = totals_of(p)
            target = f[min(T, CAP)]
            if target == T:
                newparts.append(p); continue
            drop = T - target
            m = mask(p)
            terms = [x for x in re.finditer(r':not\(#[A-Za-z_\-]+\d+\)', m)]
            if len(terms) < drop:
                raise SystemExit('cannot shrink selector enough: ' + p.strip()[:120])
            p2 = p
            for x in reversed(terms[len(terms) - drop:]):   # same positions in p and its mask
                p2 = p2[:x.start()] + p2[x.end():]
            assert totals_of(p2) == target, (totals_of(p2), target)
            removed += drop
            newparts.append(p2)
        out.append(','.join(newparts))
        pos = b
    out.append(css[pos:])
    res = ''.join(out)
    open(dst, 'w', encoding='utf8').write(res)
    json.dump({str(k): v for k, v in sorted(f.items())}, open(dst + '.map.json', 'w'))
    print('levels', len(seen), 'compressed levels', len(big), 'terms removed', removed)
    print('bytes', len(css.encode()), '->', len(res.encode()))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
