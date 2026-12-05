using System;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using NCalc;

namespace DCSBiosTRC
{
    // Evaluates the user-typed "operation" formula on a Math/Eval node (e.g. "a * 2 - 3").
    //
    // NCalc's expression language differs from the JS `new Function("a","b",...)` semantics
    // the UI used to use, in two ways that matter for parity with formulas users already typed:
    //  - Parameters must be written as [a]/[b], not bare identifiers - see
    //    https://ncalc.github.io/ncalc/articles/language/parameters.html
    //  - There is no native `cond ? then : else` ternary operator; the equivalent is the
    //    `if(cond, then, else)` function - see
    //    https://ncalc.github.io/ncalc/articles/language/operators.html
    // Transform() rewrites a formula written the "JS way" into NCalc's syntax before parsing,
    // so existing/expected formulas keep working without the user needing to learn NCalc's dialect.
    public class NCalcFormulaEvaluator : IFormulaEvaluator
    {
        private static readonly Regex VariableA = new Regex(@"\ba\b", RegexOptions.Compiled);
        private static readonly Regex VariableB = new Regex(@"\bb\b", RegexOptions.Compiled);

        // Single, non-nested ternary: "cond ? then : else" -> "if(cond, then, else)".
        // A lone "?" not immediately followed by another "?" (so "??" is left alone).
        private static readonly Regex Ternary = new Regex(@"^(.*?)\?(?!\?)(.*?):(.*)$", RegexOptions.Compiled);

        private static readonly Regex RoundCall = new Regex(@"\bRound\s*\(", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        public double Evaluate(string expression, double a, double b)
        {
            string ncalcExpression = ToNCalcSyntax(expression);
            var expr = new Expression(ncalcExpression, CultureInfo.InvariantCulture);
            expr.Parameters["a"] = a;
            expr.Parameters["b"] = b;
            object result = expr.Evaluate();
            return Convert.ToDouble(result, CultureInfo.InvariantCulture);
        }

        private static string ToNCalcSyntax(string operation)
        {
            string text = operation;

            text = Regex.Replace(text, @"Math\.max", "Max", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"Math\.min", "Min", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"Math\.pow", "Pow", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"Math\.abs", "Abs", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"Math\.sqrt", "Sqrt", RegexOptions.IgnoreCase);
            text = Regex.Replace(text, @"Math\.round", "Round", RegexOptions.IgnoreCase);

            // NCalc's built-in Round(number, digits) requires exactly two arguments, unlike
            // JS's single-argument Math.round(x)/Round(x). A formula typed the "JS way" (or
            // straight NCalc-style, since users don't know the difference) throws at evaluation
            // time otherwise - inject the missing ", 0" so Round(x) still means "nearest integer".
            text = CompleteRoundArgs(text);

            Match ternaryMatch = Ternary.Match(text);
            if (ternaryMatch.Success)
            {
                text = $"if({ternaryMatch.Groups[1].Value.Trim()},{ternaryMatch.Groups[2].Value.Trim()},{ternaryMatch.Groups[3].Value.Trim()})";
            }

            text = VariableA.Replace(text, "[a]");
            text = VariableB.Replace(text, "[b]");
            return text;
        }

        // Finds each "Round(" call and, unless it already has a top-level comma (i.e. an
        // explicit digits argument), appends ", 0" before its matching close paren. Tracks
        // paren depth rather than just splitting on "," so a comma belonging to a nested call
        // (e.g. Round(Max(a,b) * 10)) isn't mistaken for Round's own second argument. Recurses
        // into each call's own arguments first, so nested Round(...) calls are fixed too.
        private static string CompleteRoundArgs(string text)
        {
            var result = new StringBuilder();
            int i = 0;
            while (i < text.Length)
            {
                Match match = RoundCall.Match(text, i);
                if (!match.Success)
                {
                    result.Append(text, i, text.Length - i);
                    break;
                }

                int parenStart = match.Index + match.Length - 1; // index of '('
                result.Append(text, i, parenStart + 1 - i);

                int depth = 1;
                int j = parenStart + 1;
                bool hasTopLevelComma = false;
                while (j < text.Length && depth > 0)
                {
                    char c = text[j];
                    if (c == '(') depth++;
                    else if (c == ')') { depth--; if (depth == 0) break; }
                    else if (c == ',' && depth == 1) hasTopLevelComma = true;
                    j++;
                }

                string args = text.Substring(parenStart + 1, j - (parenStart + 1));
                result.Append(CompleteRoundArgs(args));
                if (!hasTopLevelComma)
                {
                    result.Append(", 0");
                }

                if (j < text.Length)
                {
                    result.Append(')');
                    i = j + 1;
                }
                else
                {
                    i = j; // unmatched '(' - nothing more to append
                }
            }
            return result.ToString();
        }
    }
}
