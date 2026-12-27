use ogun_common::{OgunError, Result};
use serde::{Deserialize, Serialize};
use std::f64::consts::{E, PI, TAU};

/// Integer value rendered across decimal, unsigned, hex, binary, and octal bases.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgrammerBases {
    /// Signed decimal representation.
    pub decimal: String,
    /// Unsigned 64-bit decimal representation.
    pub unsigned: String,
    /// Hexadecimal string representation.
    pub hex: String,
    /// Binary string representation.
    pub binary: String,
    /// Octal string representation.
    pub octal: String,
}

/// Parse decimal, `0x` hex, `0b` binary, or `0o` octal integer.
pub fn parse_programmer_int(input: &str) -> Result<i64> {
    let s = input.trim().replace('_', "");
    if s.is_empty() {
        return Err(OgunError::InvalidInput("Empty integer input".to_string()));
    }
    let (neg, body) = if let Some(rest) = s.strip_prefix('-') {
        (true, rest)
    } else {
        (false, s.as_str())
    };
    let val = if let Some(hex) = body.strip_prefix("0x").or_else(|| body.strip_prefix("0X")) {
        u64::from_str_radix(hex, 16)
    } else if let Some(bin) = body.strip_prefix("0b").or_else(|| body.strip_prefix("0B")) {
        u64::from_str_radix(bin, 2)
    } else if let Some(oct) = body.strip_prefix("0o").or_else(|| body.strip_prefix("0O")) {
        u64::from_str_radix(oct, 8)
    } else {
        body.parse::<u64>()
    }
    .map_err(|e| OgunError::InvalidInput(format!("Invalid integer '{input}': {e}")))?;

    let signed = val as i64;
    Ok(if neg { signed.wrapping_neg() } else { signed })
}

/// Parses a decimal, `0x` hex, `0b` binary, or `0o` octal integer and formats all bases.
pub fn programmer_convert(input: &str) -> Result<ProgrammerBases> {
    let v = parse_programmer_int(input)?;
    let u = v as u64;
    Ok(ProgrammerBases {
        decimal: v.to_string(),
        unsigned: u.to_string(),
        hex: format!("0x{u:X}"),
        binary: format!("0b{u:b}"),
        octal: format!("0o{u:o}"),
    })
}

/// Applies a bitwise operation (`and`, `or`, `xor`, `not`, `shl`, `shr`) and returns all bases.
pub fn programmer_bitwise(a: &str, op: &str, b: Option<&str>) -> Result<ProgrammerBases> {
    let lhs = parse_programmer_int(a)?;
    let res = match op.trim().to_ascii_lowercase().as_str() {
        "not" | "~" => !lhs,
        other => {
            let rhs = parse_programmer_int(b.unwrap_or("0"))?;
            match other {
                "and" | "&" => lhs & rhs,
                "or" | "|" => lhs | rhs,
                "xor" | "^" => lhs ^ rhs,
                "shl" | "<<" => lhs.wrapping_shl(rhs as u32),
                "shr" | ">>" => lhs.wrapping_shr(rhs as u32),
                "add" | "+" => lhs.wrapping_add(rhs),
                "sub" | "-" => lhs.wrapping_sub(rhs),
                _ => {
                    return Err(OgunError::InvalidInput(format!(
                        "Unsupported bitwise op '{other}'"
                    )));
                }
            }
        }
    };
    programmer_convert(&res.to_string())
}

// ── Recursive-Descent Scientific Expression Evaluator ──

#[derive(Debug, Clone)]
enum Token {
    Num(f64),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    Caret,
    LParen,
    RParen,
    Comma,
}

fn tokenize(expr: &str) -> Result<Vec<Token>> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = expr.chars().collect();
    let mut i = 0;

    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c.is_ascii_digit() || c == '.' {
            let start = i;
            while i < chars.len()
                && (chars[i].is_ascii_digit()
                    || chars[i] == '.'
                    || chars[i] == 'e'
                    || chars[i] == 'E'
                    || ((chars[i] == '+' || chars[i] == '-')
                        && i > start
                        && matches!(chars[i - 1], 'e' | 'E')))
            {
                i += 1;
            }
            let raw: String = chars[start..i].iter().collect();
            let n = raw
                .parse::<f64>()
                .map_err(|_| OgunError::InvalidInput(format!("Invalid number '{raw}'")))?;
            tokens.push(Token::Num(n));
            continue;
        }
        if c.is_ascii_alphabetic() || c == '_' {
            let start = i;
            while i < chars.len() && (chars[i].is_ascii_alphanumeric() || chars[i] == '_') {
                i += 1;
            }
            let ident: String = chars[start..i].iter().collect();
            tokens.push(Token::Ident(ident.to_ascii_lowercase()));
            continue;
        }
        let tok = match c {
            '+' => Token::Plus,
            '-' => Token::Minus,
            '*' => Token::Star,
            '/' => Token::Slash,
            '%' => Token::Percent,
            '^' => Token::Caret,
            '(' => Token::LParen,
            ')' => Token::RParen,
            ',' => Token::Comma,
            _ => {
                return Err(OgunError::InvalidInput(format!(
                    "Unexpected character '{c}' in expression"
                )));
            }
        };
        tokens.push(tok);
        i += 1;
    }
    Ok(tokens)
}

const MAX_EXPR_DEPTH: usize = 128;
const MAX_EXPR_TOKENS: usize = 10_000;

struct Parser {
    tokens: Vec<Token>,
    pos: usize,
    depth: usize,
}

impl Parser {
    fn enter_depth(&mut self) -> Result<()> {
        if self.depth >= MAX_EXPR_DEPTH {
            return Err(OgunError::InvalidInput(format!(
                "Expression nesting depth exceeded ({MAX_EXPR_DEPTH})"
            )));
        }
        self.depth += 1;
        Ok(())
    }

    fn leave_depth(&mut self) {
        self.depth = self.depth.saturating_sub(1);
    }

    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<Token> {
        if self.pos < self.tokens.len() {
            let t = self.tokens[self.pos].clone();
            self.pos += 1;
            Some(t)
        } else {
            None
        }
    }

    fn parse_add_sub(&mut self) -> Result<f64> {
        let mut left = self.parse_mul_div()?;
        while let Some(tok) = self.peek() {
            match tok {
                Token::Plus => {
                    self.next();
                    left += self.parse_mul_div()?;
                }
                Token::Minus => {
                    self.next();
                    left -= self.parse_mul_div()?;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_mul_div(&mut self) -> Result<f64> {
        let mut left = self.parse_pow()?;
        while let Some(tok) = self.peek() {
            match tok {
                Token::Star => {
                    self.next();
                    left *= self.parse_pow()?;
                }
                Token::Slash => {
                    self.next();
                    let rhs = self.parse_pow()?;
                    if rhs == 0.0 {
                        return Err(OgunError::InvalidInput("Division by zero".to_string()));
                    }
                    left /= rhs;
                }
                Token::Percent => {
                    self.next();
                    let rhs = self.parse_pow()?;
                    if rhs == 0.0 {
                        return Err(OgunError::InvalidInput("Modulo by zero".to_string()));
                    }
                    left %= rhs;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_pow(&mut self) -> Result<f64> {
        let base = self.parse_unary()?;
        if matches!(self.peek(), Some(Token::Caret)) {
            self.next();
            self.enter_depth()?;
            let res = self.parse_pow();
            self.leave_depth();
            let exp = res?;
            Ok(base.powf(exp))
        } else {
            Ok(base)
        }
    }

    fn parse_unary(&mut self) -> Result<f64> {
        match self.peek() {
            Some(Token::Plus) => {
                self.next();
                self.enter_depth()?;
                let res = self.parse_unary();
                self.leave_depth();
                res
            }
            Some(Token::Minus) => {
                self.next();
                self.enter_depth()?;
                let res = self.parse_unary();
                self.leave_depth();
                Ok(-res?)
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Result<f64> {
        match self.next() {
            Some(Token::Num(n)) => Ok(n),
            Some(Token::LParen) => {
                self.enter_depth()?;
                let res = self.parse_add_sub();
                self.leave_depth();
                let v = res?;
                match self.next() {
                    Some(Token::RParen) => Ok(v),
                    _ => Err(OgunError::InvalidInput("Unclosed parenthesis".to_string())),
                }
            }
            Some(Token::Ident(name)) => {
                if matches!(self.peek(), Some(Token::LParen)) {
                    self.next();
                    self.enter_depth()?;
                    let mut args = Vec::new();
                    if !matches!(self.peek(), Some(Token::RParen)) {
                        loop {
                            match self.parse_add_sub() {
                                Ok(val) => args.push(val),
                                Err(err) => {
                                    self.leave_depth();
                                    return Err(err);
                                }
                            }
                            if matches!(self.peek(), Some(Token::Comma)) {
                                self.next();
                            } else {
                                break;
                            }
                        }
                    }
                    self.leave_depth();
                    if !matches!(self.next(), Some(Token::RParen)) {
                        return Err(OgunError::InvalidInput(format!(
                            "Missing ')' in call to {name}"
                        )));
                    }
                    eval_func(&name, &args)
                } else {
                    match name.as_str() {
                        "pi" => Ok(PI),
                        "e" => Ok(E),
                        "tau" => Ok(TAU),
                        _ => Err(OgunError::InvalidInput(format!(
                            "Unknown constant or function '{name}'"
                        ))),
                    }
                }
            }
            _ => Err(OgunError::InvalidInput(
                "Unexpected end of expression".to_string(),
            )),
        }
    }
}

fn eval_func(name: &str, args: &[f64]) -> Result<f64> {
    let unary = || -> Result<f64> {
        if args.len() != 1 {
            return Err(OgunError::InvalidInput(format!(
                "{name}() expects 1 argument"
            )));
        }
        Ok(args[0])
    };
    let binary = || -> Result<(f64, f64)> {
        if args.len() != 2 {
            return Err(OgunError::InvalidInput(format!(
                "{name}() expects 2 arguments"
            )));
        }
        Ok((args[0], args[1]))
    };

    match name {
        "sin" => Ok(unary()?.sin()),
        "cos" => Ok(unary()?.cos()),
        "tan" => Ok(unary()?.tan()),
        "asin" => Ok(unary()?.asin()),
        "acos" => Ok(unary()?.acos()),
        "atan" => Ok(unary()?.atan()),
        "sqrt" => Ok(unary()?.sqrt()),
        "cbrt" => Ok(unary()?.cbrt()),
        "abs" => Ok(unary()?.abs()),
        "ln" => Ok(unary()?.ln()),
        "log" | "log10" => Ok(unary()?.log10()),
        "log2" => Ok(unary()?.log2()),
        "exp" => Ok(unary()?.exp()),
        "floor" => Ok(unary()?.floor()),
        "ceil" => Ok(unary()?.ceil()),
        "round" => Ok(unary()?.round()),
        "deg" => Ok(unary()?.to_degrees()),
        "rad" => Ok(unary()?.to_radians()),
        "pow" => {
            let (a, b) = binary()?;
            Ok(a.powf(b))
        }
        "min" => {
            let (a, b) = binary()?;
            Ok(a.min(b))
        }
        "max" => {
            let (a, b) = binary()?;
            Ok(a.max(b))
        }
        _ => Err(OgunError::InvalidInput(format!(
            "Unknown function '{name}'"
        ))),
    }
}

/// Evaluates an arithmetic/scientific expression string safely without code execution.
pub fn eval_expression(expr: &str) -> Result<f64> {
    let tokens = tokenize(expr)?;
    if tokens.is_empty() {
        return Err(OgunError::InvalidInput("Expression is empty".to_string()));
    }
    if tokens.len() > MAX_EXPR_TOKENS {
        return Err(OgunError::InvalidInput(format!(
            "Expression exceeds maximum token limit ({MAX_EXPR_TOKENS})"
        )));
    }
    let mut parser = Parser {
        tokens,
        pos: 0,
        depth: 0,
    };
    let val = parser.parse_add_sub()?;
    if parser.pos < parser.tokens.len() {
        return Err(OgunError::InvalidInput(
            "Unexpected trailing tokens in expression".to_string(),
        ));
    }
    if !val.is_finite() {
        return Err(OgunError::InvalidInput(
            "Result is not a finite number".to_string(),
        ));
    }
    Ok(val)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_scientific_and_programmer_math() {
        assert!((eval_expression("2 + 3 * 4^2").unwrap() - 50.0).abs() < 1e-9);
        assert!((eval_expression("sqrt(144) + sin(pi / 2)").unwrap() - 13.0).abs() < 1e-9);

        let bases = programmer_convert("0xFF").unwrap();
        assert_eq!(bases.decimal, "255");
        assert_eq!(bases.binary, "0b11111111");
        assert_eq!(bases.octal, "0o377");

        let xor = programmer_bitwise("0b1010", "xor", Some("0b1100")).unwrap();
        assert_eq!(xor.binary, "0b110");
    }

    #[test]
    fn rejects_excessively_nested_expressions() {
        let deep = format!("{}1{}", "(".repeat(500), ")".repeat(500));
        let err = eval_expression(&deep).unwrap_err();
        assert!(matches!(err, OgunError::InvalidInput(_)));
    }
}
