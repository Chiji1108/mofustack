use receipt_models::*;

fn main() -> Result<(), MofuValidationError> {
    let receipt = Receipt {
        id: "DCB5F442-705A-4EAA-9786-E18F08344AB9".parse()?,
        title: "é".into(),
        seats: 0,
        balance: i64::MIN,
        sequence: u64::MAX,
        reference: "100000000000000000000000000000000000007".parse()?,
        price: "125.5".parse()?,
        currency: ReceiptCurrency::Usd,
        ratio: 0.0,
        paid: false,
        day: "2028-03-01".into(),
        opens: "09:00".into(),
        created_at: "2028-03-01T08:00:00.123456789+09:00".parse()?,
        ticket: vec![0, 255, 128],
        memo: MofuField::Missing,
    }
    .validated()?;

    let mut form = ReceiptForm::from(receipt.clone());
    form.price = "125.555".into();
    let error = ReceiptForm::PRICE.validate(&form.price).unwrap_err();
    assert_eq!(error.issues[0].code, "decimal.scale");
    assert_eq!(error.issues[0].path, [MofuPathPart::Key("price".into())]);
    assert_eq!(error.issues[0].limit, Some(2.0));
    let rounded = MofuDecimal::<24, 2>::rounded(&form.price, MofuRounding::HalfEven)?;
    assert_eq!(rounded.to_string(), "125.56");
    form.price = "125.500".into();
    form.opens = "09:00:00".into();
    form.ratio = "-0.0".into();
    form.created_at = "2028-02-29T23:00:00.123456789Z".into();
    let saved = form.validated()?;
    assert!(saved.same_value(&receipt));
    assert_eq!(saved.sequence, u64::MAX);
    assert_eq!(saved.price.unscaled().as_str(), "12550");
    assert_eq!(saved.id.as_str(), "dcb5f442-705a-4eaa-9786-e18f08344ab9");

    let patch = ReceiptPatch {
        title: Some("e\u{0301}".into()),
        paid: Some(true),
        memo: MofuField::Value(None),
        ..Default::default()
    };
    let changed = patch.clone().apply_to(saved.clone())?;
    assert_eq!(ReceiptPatch::diff(&saved, &changed)?, patch);
    assert_eq!(changed.changed_fields(&receipt), ["title", "paid", "memo"]);
    assert!(!Receipt::MEMO.same_value(&MofuField::Missing, &MofuField::Value(None)));
    assert!(Receipt::OPENS.same_value("09:00", "09:00:00"));
    // A missing memo comes before null, then text in the order of its code points.
    let text = |s: &str| MofuField::Value(Some(s.to_owned()));
    let memos = [
        MofuField::Missing,
        MofuField::Value(None),
        text("\u{FF01}"),
        text("🐾"),
    ];
    let mut receipts: Vec<_> = (memos.iter().rev())
        .map(|memo| Receipt {
            memo: memo.clone(),
            ..receipt.clone()
        })
        .collect();
    receipts.sort_by(Receipt::by_memo);
    assert!(receipts.iter().map(|r| &r.memo).eq(&memos));
    let before = MofuInstant::new(-1, 999_999_999)?;
    assert_eq!(before.to_string(), "1969-12-31T23:59:59.999999999Z");
    assert_eq!(before.exact_epoch_milliseconds(), None);
    assert_eq!(before.floor_epoch_milliseconds(), -1);
    assert!(MofuInstant::from_epoch_milliseconds(i64::MIN).is_err());
    assert!(MofuInstant::from_epoch_milliseconds(i64::MAX).is_err());
    assert!(MofuInstant::new(-1, 1_000_000_000).is_err());
    assert_eq!(
        MofuDecimal::from_unscaled(saved.price.unscaled().clone())?,
        saved.price
    );
    println!("Receipt {} at {}", saved.price, saved.created_at);
    Ok(())
}
