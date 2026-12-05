#!/usr/bin/env python3
"""Generate src/js/40-damage-decal-script.js from the game's decompiled decal script.

The damage calculator runs the game's own decal code instead of a hand-written copy. Two UnrealScript
functions from BrgGame.upk are translated line by line into JavaScript:

  BrgCommonPawn_CustomChara.GetSkillStatus   what every equipped decal adds to the fighter
  BrgCommonPawn_CustomChara.IsEnableEqSkill  whether a decal is active (the game greys out inactive icons)

The decompiled script is goto-based, so each function becomes a `while (true) switch (pc)` loop with one
case per bytecode label. Every float operation is rounded to 32 bits (Math.fround), as the game does it,
because a truncated attack value can move by 1 otherwise.

Inputs (made while reverse-engineering the game, not kept in this repo):
  all.uc              the decompiled BrgGame script (GetSkillStatus and IsEnableEqSkill are read from it)
  skst.txt            BrgSkillStatus struct layout (field name and type per offset)
  chst.txt            BrgCharaStatus struct layout
  skst_defaults.json  fields the native InitializeSkillStatusStruct sets to 1.0 (the rest start at 0)

Usage: python tools/gen-decal-script.py <folder with the inputs> [output.js]
"""
import json
import os
import re
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'src', 'js', '40-damage-decal-script.js')


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


# ---- struct field types -------------------------------------------------------------------------
def layout(text):
    out = {}
    for line in text.split('\n'):
        m = re.match(r'\s+0x[0-9a-f]+ (\w+) : (.*)', line)
        if m:
            out.setdefault(m.group(1), m.group(2))
    return out


SK = layout(read('skst.txt'))
CH = layout(read('chst.txt'))
INT_FIELDS = {n for n, t in SK.items() if t.startswith('Int')} | {'CharaStatus.' + n for n, t in CH.items() if t.startswith('Int')}
BOOL_FIELDS = {n for n, t in SK.items() if t.startswith('bool')}
DEFAULTS = json.loads(read('skst_defaults.json'))


# ---- expression translation ------------------------------------------------------------------------
def tokenize(s):
    toks = []
    i = 0
    while i < len(s):
        c = s[i]
        if c.isspace():
            i += 1
            continue
        m = re.match(r'"[^"]*"|\d+\.\d+(?:e-?\d+)?|\d+|[A-Za-z_][A-Za-z0-9_]*|->|==|!=|<=|>=|&&|\|\||\+\+|[-+*/<>!().,\[\]$]', s[i:])
        if not m:
            raise ValueError('cannot tokenize: ' + s[i:])
        toks.append(m.group(0))
        i += len(m.group(0))
    return toks


class Parser:
    """Recursive-descent parser for the decompiler's fully parenthesised expressions. Returns (js, type)."""

    def __init__(self, toks, locals_):
        self.t = toks
        self.i = 0
        self.locals = locals_

    def peek(self, k=0):
        return self.t[self.i + k] if self.i + k < len(self.t) else None

    def eat(self, tok=None):
        t = self.t[self.i]
        if tok is not None and t != tok:
            raise ValueError(f'expected {tok}, got {t} in {" ".join(self.t)}')
        self.i += 1
        return t

    def parse(self):
        e = self.expr()
        if self.i != len(self.t):
            raise ValueError('trailing tokens: ' + ' '.join(self.t[self.i:]))
        return e

    def expr(self):
        return self.binary(0)

    PREC = [['||'], ['&&'], ['==', '!=', '<', '>', '<=', '>='], ['+', '-', '$'], ['*', '/']]

    def binary(self, level):
        if level == len(self.PREC):
            return self.unary()
        left = self.binary(level + 1)
        while self.peek() in self.PREC[level]:
            op = self.eat()
            right = self.binary(level + 1)
            left = self.combine(op, left, right)
        return left

    def combine(self, op, a, b):
        (ja, ta), (jb, tb) = a, b
        if op in ('||', '&&'):
            return f'({ja} {op} {jb})', 'bool'
        if op in ('==', '!=', '<', '>', '<=', '>='):
            jop = {'==': '===', '!=': '!=='}.get(op, op)
            if 'null' in (ja, jb):
                jop = {'===': '==', '!==': '!='}.get(jop, jop)
            return f'({ja} {jop} {jb})', 'bool'
        if op == '$':
            return f'({ja} + {jb})', 'str'
        if ta == 'int' and tb == 'int':
            if op == '/':
                return f'Math.trunc({ja} / {jb})', 'int'
            return f'(({ja} {op} {jb}) | 0)', 'int'
        return f'dmgF({ja} {op} {jb})', 'float'

    def unary(self):
        t = self.peek()
        if t == '!':
            self.eat()
            j, _ = self.unary()
            return f'!{j}', 'bool'
        if t == '-':
            self.eat()
            j, ty = self.unary()
            return f'(-{j})', ty
        if t == '(':
            self.eat()
            e = self.expr()
            self.eat(')')
            return e
        return self.postfix()

    def args(self):
        self.eat('(')
        out = []
        while self.peek() != ')':
            if self.peek() == ',':
                self.eat()
                continue
            out.append(self.expr())
        self.eat(')')
        return out

    def postfix(self):
        t = self.eat()
        if re.match(r'^\d+\.\d+', t):
            return f'dmgF({t})', 'float'
        if re.match(r'^\d+$', t):
            return t, 'int'
        if t.startswith('"'):
            return t, 'str'
        if t in ('true', 'false'):
            return t, 'bool'
        if t == 'none':
            return 'null', 'obj'
        if t == 'out':  # "out SkillStatus.X" inside an expression reads the struct
            return self.postfix()
        # casts
        if t == 'Byte' and self.peek() == '->':
            self.eat('->')
            self.eat('Int')
            (j, _), = self.args()
            return j, 'int'
        if t == 'float':
            (j, _), = self.args()
            return f'dmgF({j})', 'float'
        if t == 'int':
            (j, _), = self.args()
            return f'Math.trunc({j})', 'int'
        # game helpers, answered by the calculator's context object
        if t == 'GetWeaponType':
            (j, _), = self.args()
            return f'ctx.weaponType({j})', 'int'
        if t == 'GetEquipSeriesArmorNum':
            (a, _), (b, _) = self.args()
            return f'ctx.seriesArmorNum({a}, {b})', 'int'
        if t in ('IsDoubleGrip', 'IsEquipMilitaryGun', 'IsFortRevenge'):
            self.args()
            return f'ctx.{t[0].lower() + t[1:]}()', 'bool'
        if t in ('IsEquipAttackAttr', 'IsEquipWeaponType'):
            (j, _), = self.args()
            return f'ctx.{t[0].lower() + t[1:]}({j})', 'bool'
        if t == 'GetPrevantDeathNum':
            a = self.args()
            return f'ctx.getPrevantDeathNum({", ".join(x for x, _ in a)})', 'int'
        if t == 'BrgWeapon_GunBase':
            self.eat('(')
            arm = self.eat('self')
            self.eat('.')
            arm = self.eat()
            self.eat(')')
            return f'ctx.isGun("{arm[-1]}")', 'gun'
        if t == 'BrgGameInfo':
            # BrgGameInfo(Engine.Engine.GetCurrentWorldInfo().self.Game).<chain>
            depth = 0
            while True:
                x = self.eat()
                if x == '(':
                    depth += 1
                elif x == ')':
                    depth -= 1
                    if depth == 0:
                        break
            chain = []
            while self.peek() == '.':
                self.eat('.')
                name = self.eat()
                if name == 'self':
                    continue
                chain.append(name)
                if self.peek() == '(':
                    a = self.args()
                    chain[-1] += '(' + ', '.join(x for x, _ in a) + ')'
            key = '.'.join(chain)
            table = {
                'GetAssaultFortFlag()': ('ctx.fortAssault', 'bool'),
                'IsFortRevenge()': ('ctx.fortRevenge', 'bool'),
                'mDatabase': ('ctx.db', 'obj'),
                'mUserData.GetEscapeDieCount()': ('ctx.escapeDieCount', 'int'),
                'mAIDirector.GetNumEnemyTargetToMySelf(ctx.pawn)': ('ctx.enemiesTargeting', 'int'),
            }
            if key.startswith('mUserData.GetPlaylog('):
                return 'ctx.loadPlaylog()', 'void'
            if key not in table:
                raise ValueError('unknown game call: ' + key)
            return table[key]
        if t == 'lDatabase' and self.peek() == '.':
            self.eat('.')
            fn = self.eat()
            a = self.args()
            return f'ctx.dbGetSkill({a[0][0]}, (r) => {{ lSkill = r; }})', 'bool'
        # names
        name = t
        ty = None
        js = None
        if name == 'self':
            self.eat('.')
            name = self.eat()
            if name == 'mPawn':
                if self.peek() == '.':
                    self.eat('.')
                    self.eat('self')
                    self.eat('.')
                    fld = self.eat()
                    js, ty = f'ctx.pawn.{fld}', ('int' if fld in ('Health', 'HealthMax') else 'any')
                else:
                    js, ty = 'ctx.pawn', 'obj'
            elif name == 'mEquipStatus':
                js, ty = 'ctx.equip', 'obj'
            elif name == 'mSkillStatus':
                js, ty = 'ctx.skillStatus', 'obj'
            elif name in ('meArmLWeaponType', 'meArmRWeaponType', 'mbFrog', 'mbArmorPiercingShot'):
                js, ty = f'ctx.{name}', 'any'
            elif name == 'mUserData':
                js, ty = 'ctx.userData', 'obj'
            else:
                raise ValueError('unknown self field: ' + name)
        elif name in ('SkillStatus',):
            js, ty = 'S', 'obj'
        elif name == 'TotalStatus':
            js, ty = 'T', 'obj'
        elif name == 'PawnStatus':
            js, ty = 'P', 'obj'
        elif name in self.locals:
            js, ty = name, self.locals[name]
        else:
            raise ValueError('unknown name: ' + name)
        path = []
        while self.peek() in ('.', '['):
            if self.eat() == '.':
                fld = self.eat()
                if fld == 'self':
                    continue
                path.append(fld)
                js += '.' + fld
            else:
                (ij, _) = self.expr()
                self.eat(']')
                js += f'[{ij}]'
                path.append('[]')
        if path:
            ty = field_type(js, path)
        return js, ty


def field_type(js, path):
    last = path[-1]
    if js.startswith('S.') or js.startswith('T.'):
        joined = '.'.join(p for p in path if p != '[]')
        if joined in INT_FIELDS or last in ('ArmLAttackPower', 'ArmRAttackPower', 'NakedAttackPower', 'NakedAtkPower', 'DefencePower'):
            return 'int'
        if joined in BOOL_FIELDS:
            return 'bool'
        if js.startswith('T.CharaStatus') or js.startswith('S.CharaStatus'):
            return 'int'
        return 'float'
    if last in ('Length', 'length'):
        return 'int'
    if last == '[]':
        return 'float' if 'AttrParamArray' in js else ('int' if 'mVals' in js else 'any')
    if last in ('mType', 'mPremium') or 'CategoryArmorNum' in js or 'CategoryDef' in js or 'CategoryArm' in js:
        return 'int' if last != 'mType' else 'str'
    if last in ('Health', 'HealthMax', 'mTotal_died_cnt', 'BagSpareNum'):
        return 'int'
    return 'float'


def tr(expr, locals_):
    expr = expr.replace('.Length', '.length').replace(', <empty>', '').replace('(<empty>)', '()')
    return Parser(tokenize(expr), locals_).parse()


# ---- statements -----------------------------------------------------------------------------------
def translate(text, func, locals_, prologue):
    lines = [l for l in text.split('\n') if re.match(r'^L[0-9a-f]{4}: ', l)]
    out = []
    labels = []
    for line in lines:
        lab, stmt = line.split(': ', 1)
        pc = int(lab[1:], 16)
        labels.append(pc)
        out.append(f'      case {pc}:')
        js = statement(stmt.strip(), locals_)
        if js:
            out.append('        ' + js)
    body = '\n'.join(out)
    return f'''function {func} {{
{prologue}
  let pc = 0, sw = null;
  for (;;) {{
    switch (pc) {{
{body}
        return;
      default:
        throw new Error('{func.split("(")[0]}: bad jump ' + pc);
    }}
  }}
}}'''


def statement(s, L):
    if s in ('EOS', 'nothing', 'return nothing', 'iteratornext', 'iteratorpop', 'default:'):
        return 'return;' if s == 'return nothing' else ''
    m = re.match(r'^if !\((.*)\) goto L([0-9a-f]+)$', s)
    if m:
        c, _ = tr(m.group(1), L)
        return f'if (!({c})) {{ pc = {int(m.group(2), 16)}; continue; }}'
    m = re.match(r'^goto L([0-9a-f]+)$', s)
    if m:
        return f'pc = {int(m.group(1), 16)}; continue;'
    m = re.match(r'^switch\((.*)\)$', s)
    if m:
        c, _ = tr(m.group(1), L)
        return f'sw = {c};'
    m = re.match(r'^case (.*): \(next L([0-9a-f]+)\)$', s)
    if m:
        return f'if (sw !== {m.group(1)}) {{ pc = {int(m.group(2), 16)}; continue; }}'
    m = re.match(r'^return (.*)$', s)
    if m:
        if m.group(1) == 'return':
            return 'return RET;'
        c, _ = tr(m.group(1), L)
        return f'return {c};'
    if s == 'InitializeSkillStatusStruct(out SkillStatus)':
        return 'ctx.initSkillStatus(S);'
    if s.startswith('GetSkillStatus_IndependentPawnStatus('):
        return 'ctx.nativeSkillStatus(S, SkillArray, T);'
    if s.startswith('SetSkillLimit('):
        return 'ctx.setSkillLimit(SkillArray[Index].type, S);'
    m = re.match(r'^\+\+(\w+)$', s)
    if m:
        return f'{m.group(1)}++;'
    m = re.match(r'^\(out (\w+(?:\.\w+|\[\d+\])*) (\+=|-=|\*=) (.*)\)$', s) or re.match(r'^\((\w+) (\+=|-=|\*=) (.*)\)$', s)
    if m:
        target, op, rhs = m.groups()
        tj, tt = tr(target, L)
        rj, rt = tr(rhs, L)
        o = op[0]
        if tt == 'int':
            return f'{tj} = (({tj} {o} {rj}) | 0);' if rt == 'int' else f'{tj} = Math.trunc({tj} {o} {rj});'
        return f'{tj} = dmgF({tj} {o} {rj});'
    m = re.match(r'^out (\w+(?:\.\w+|\[\d+\])*) = (.*)$', s)
    if m:
        tj, tt = tr(m.group(1), L)
        rj, rt = tr(m.group(2), L)
        if tt == 'int' and rt != 'int':
            return f'{tj} = Math.trunc({rj});'
        if tt == 'float':
            return f'{tj} = dmgF({rj});'
        return f'{tj} = {rj};'
    m = re.match(r'^(\w+) = (.*)$', s)
    if m:
        name, rhs = m.groups()
        if name in ('lDatabase', 'playlog'):
            rj, _ = tr(rhs, L)
            return f'{name} = {rj};'
        rj, rt = tr(rhs, L)
        lt = L.get(name, 'any')
        if lt == 'int' and rt != 'int':
            return f'{name} = Math.trunc({rj});'
        if lt == 'float':
            return f'{name} = dmgF({rj});'
        return f'{name} = {rj};'
    m = re.match(r'^(.*GetPlaylog\(playlog\))$', s)
    if m:
        return 'playlog = ctx.loadPlaylog();'
    raise ValueError('unknown statement: ' + s)


def locals_of(header):
    out = {}
    for part in header.split(';'):
        m = re.match(r'\s*(\w+) (\w+)', part)
        if m:
            t = {'Int': 'int', 'Float': 'float', 'Bool': 'bool', 'Str': 'str'}.get(m.group(1), 'any')
            out[m.group(2)] = t
    return out


def func_text(text, name):
    start = text.index('// ' + name + ' ')
    nxt = re.compile(r'\n// \w+\.\w+ +native=').search(text, start + 5)
    return text[start:nxt.start() if nxt else len(text)]


ALL = read('all.uc')
skill = func_text(ALL, 'BrgCommonPawn_CustomChara.GetSkillStatus')
gss_header = re.search(r'// vars: (.*)', skill).group(1)
gss_locals = locals_of(gss_header)
gss_locals.update({'SkillArray': 'arr', 'Skill': 'obj', 'playlog': 'obj'})
for k in ('SkillStatus', 'TotalStatus', 'PawnStatus'):
    gss_locals.pop(k, None)
# The script reads Skill.mVals / mType: give the JS skill rows those names
skill = skill.replace('SkillArray[Index].mType', 'SkillArray[Index].type').replace('Skill.mVals', 'Skill.vals').replace('playlog.mDied.mTotal_died_cnt', 'playlog.totalDied')
gss_locals['Skill'] = 'obj'


iee = func_text(ALL, 'BrgCommonPawn_CustomChara.IsEnableEqSkill')
iee_locals = locals_of(re.search(r'// vars: (.*)', iee).group(1))
iee_locals.pop('ReturnValue', None)
iee_locals.update({'lSkill': 'obj', 'lDatabase': 'obj'})
iee = iee.replace('lSkill.mVals', 'lSkill.vals').replace('lSkill.mType', 'lSkill.type').replace('lSkill.mPremium', 'lSkill.premium')


def decl(locals_, skip):
    out = []
    for n, t in locals_.items():
        if n in skip:
            continue
        out.append(f'{n} = {"0" if t in ("int", "float") else "false" if t == "bool" else "null"}')
    return '  let ' + ', '.join(out) + ';' if out else ''


gss_js = translate(skill, 'dmgScriptSkillStatus(S, SkillArray, T, P, ctx)', gss_locals, decl(gss_locals, {'SkillArray'}))
iee_js = translate(iee, 'dmgScriptIsEnableEqSkill(SkillID, ctx)', iee_locals, decl(iee_locals, {'SkillID'}) + '\n  const RET = false;')
# the IsEnableEqSkill function returns true after the switch (its last real line is "return true")

ints = sorted(n for n, t in SK.items() if t.startswith('Int'))
floats = sorted(n for n, t in SK.items() if t.startswith('Float') and not t.startswith('Float['))
arrays = {n: int(re.match(r'Float\[(\d+)\]', t).group(1)) for n, t in SK.items() if t.startswith('Float[')}
bools = sorted(n for n, t in SK.items() if t.startswith('bool'))
chara = sorted(CH)

header = '''// ==== Damage calculator: the game's decal script, translated ====
// GENERATED by tools/gen-decal-script.py from the decompiled game script. Don't edit by hand: change the generator
// and run it again. See docs/damage-formula.md ("Decals") for what these functions do.
//
// dmgScriptSkillStatus(S, skills, T, P, ctx): BrgCommonPawn_CustomChara.GetSkillStatus. Fills the decal status S
//   from the equipped decals (rows {type, vals[6], premium}), the fighter's totals before decals (T) and the pawn
//   state (P). ctx answers what the script asks the game (weapon types, armour series, HP, Fort, ...).
// dmgScriptIsEnableEqSkill(skillId, ctx): BrgCommonPawn_CustomChara.IsEnableEqSkill. False when the decal's
//   condition isn't met right now (the game greys out its icon).
// Every float operation goes through dmgF() (Math.fround, 32-bit rounding) because the game computes in 32-bit floats.
'''

fields = f'''
const DMG_SKST_INT = {json.dumps(ints)};
const DMG_SKST_FLOAT = {json.dumps(floats)};
const DMG_SKST_ARRAYS = {json.dumps(arrays)};
const DMG_SKST_BOOL = {json.dumps(bools)};
const DMG_SKST_CHARA = {json.dumps(chara)};
// Fields InitializeSkillStatusStruct (native) sets to 1.0; everything else starts at 0 / false.
const DMG_SKST_ONES = {json.dumps(DEFAULTS["ones"])};
// The decal types the script switch handles (the rest are handled by the native helper, see 41-damage-engine.js).
const DMG_SCRIPT_TYPES = {json.dumps(sorted(set(re.findall(r'case "(SKLTP_\w+)"', skill))))};
'''

with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    f.write(header + fields + '\n' + gss_js + '\n\n' + iee_js + '\n')
print('wrote', OUT)
