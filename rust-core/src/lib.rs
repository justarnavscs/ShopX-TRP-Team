// SPDX-License-Identifier: MIT OR Apache-2.0

/// Calculates a nonnegative proportional amount, rounded to the nearest unit
/// with ties rounded up. Returns zero for an invalid zero denominator and
/// saturates when the result exceeds u64.
#[no_mangle]
pub extern "C" fn shopx_round_ratio(amount: u64, part: u64, whole: u64) -> u64 {
    if whole == 0 {
        return 0;
    }
    let numerator = u128::from(amount) * u128::from(part) + u128::from(whole / 2);
    let result = numerator / u128::from(whole);
    u64::try_from(result).unwrap_or(u64::MAX)
}

#[cfg(test)]
mod tests {
    use super::shopx_round_ratio;

    #[test]
    fn rounds_tax_to_paise() {
        assert_eq!(shopx_round_ratio(42_500, 500, 10_000), 2_125);
        assert_eq!(shopx_round_ratio(101, 500, 10_000), 5);
        assert_eq!(shopx_round_ratio(110, 500, 10_000), 6);
    }

    #[test]
    fn allocates_cost_proportionally() {
        assert_eq!(shopx_round_ratio(101, 1, 2), 51);
        assert_eq!(shopx_round_ratio(71_003, 7, 7), 71_003);
        assert_eq!(shopx_round_ratio(u64::MAX, 1, 1), u64::MAX);
    }
}

/// Adds a debit and credit to a signed ledger balance in integer paise.
#[no_mangle]
pub extern "C" fn shopx_posting_delta(balance: i64, debit: u64, credit: u64) -> i64 {
    let result = i128::from(balance) + i128::from(debit) - i128::from(credit);
    i64::try_from(result).unwrap_or_else(|_| if result.is_negative() { i64::MIN } else { i64::MAX })
}

/// Allocates a rounded amount to the newly returned quantity after earlier returns.
#[no_mangle]
pub extern "C" fn shopx_return_share(amount: u64, previous: u64, count: u64, total: u64) -> u64 {
    shopx_round_ratio(amount, previous.saturating_add(count), total)
        .saturating_sub(shopx_round_ratio(amount, previous, total))
}

#[cfg(test)]
mod ledger_tests {
    use super::{shopx_posting_delta, shopx_return_share};

    #[test]
    fn posting_delta_preserves_signed_paise() {
        assert_eq!(shopx_posting_delta(500, 25, 800), -275);
        assert_eq!(shopx_posting_delta(-275, 800, 25), 500);
    }

    #[test]
    fn splitting_returns_preserves_the_original_amount() {
        assert_eq!(shopx_return_share(101, 0, 1, 3), 34);
        assert_eq!(shopx_return_share(101, 1, 1, 3), 33);
        assert_eq!(shopx_return_share(101, 2, 1, 3), 34);
    }
}
