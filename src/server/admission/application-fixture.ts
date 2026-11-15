// For tests: the parts of an online application every test fills the same way: a tiny real
// JPEG as the photo, the parents' English names, NIDs and work, and an address in Jamalpur Sadar (division 8 → district 63 → upazila 475
// → union 4400 Digpait). Spread into the form's fields: { ...APPLICATION_FILLER, nameBn: … }.
export const TEST_PHOTO = "data:image/jpeg;base64,/9j/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAoAB4DASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAL/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCoAUkAAAAAAAAAB//Z";

export const APPLICATION_FILLER: Record<string, string> = {
  photo: TEST_PHOTO,
  fatherNameEn: "MD. KARIM UDDIN", fatherNid: "1234567890", fatherOccupation: "কৃষক",
  motherNameEn: "SALMA BEGUM", motherNid: "9876543210", motherOccupation: "গৃহিণী",
  "present.division": "8", "present.district": "63", "present.upazila": "475", "present.union": "4400",
  "present.village": "চরপাড়া", "present.postOffice": "Jamalpur", "present.postCode": "2000",
  sameAddress: "on",
};
