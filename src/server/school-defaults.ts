// Default master data every new school starts with.
// Used by createSchool() (src/server/super/schools.ts) and prisma/seed.ts.
import type { FeeFrequency, Level } from "@prisma/client";

export const DEFAULT_CLASSES: {
  order: number;
  nameBn: string;
  nameEn: string;
  level: Level;
  hasGroups: boolean;
}[] = [
  { order: 1, nameBn: "প্লে", nameEn: "Play", level: "PRE_PRIMARY", hasGroups: false },
  { order: 2, nameBn: "নার্সারি", nameEn: "Nursery", level: "PRE_PRIMARY", hasGroups: false },
  { order: 3, nameBn: "কেজি", nameEn: "KG", level: "PRE_PRIMARY", hasGroups: false },
  { order: 4, nameBn: "প্রথম শ্রেণি", nameEn: "Class One", level: "PRIMARY", hasGroups: false },
  { order: 5, nameBn: "দ্বিতীয় শ্রেণি", nameEn: "Class Two", level: "PRIMARY", hasGroups: false },
  { order: 6, nameBn: "তৃতীয় শ্রেণি", nameEn: "Class Three", level: "PRIMARY", hasGroups: false },
  { order: 7, nameBn: "চতুর্থ শ্রেণি", nameEn: "Class Four", level: "PRIMARY", hasGroups: false },
  { order: 8, nameBn: "পঞ্চম শ্রেণি", nameEn: "Class Five", level: "PRIMARY", hasGroups: false },
  { order: 9, nameBn: "ষষ্ঠ শ্রেণি", nameEn: "Class Six", level: "SECONDARY", hasGroups: false },
  { order: 10, nameBn: "সপ্তম শ্রেণি", nameEn: "Class Seven", level: "SECONDARY", hasGroups: false },
  { order: 11, nameBn: "অষ্টম শ্রেণি", nameEn: "Class Eight", level: "SECONDARY", hasGroups: false },
  { order: 12, nameBn: "নবম শ্রেণি", nameEn: "Class Nine", level: "SECONDARY", hasGroups: true },
  { order: 13, nameBn: "দশম শ্রেণি", nameEn: "Class Ten", level: "SECONDARY", hasGroups: true },
  { order: 14, nameBn: "একাদশ শ্রেণি", nameEn: "Class Eleven", level: "HIGHER_SECONDARY", hasGroups: true },
  { order: 15, nameBn: "দ্বাদশ শ্রেণি", nameEn: "Class Twelve", level: "HIGHER_SECONDARY", hasGroups: true },
];

export const DEFAULT_GROUPS = [
  { nameBn: "বিজ্ঞান", nameEn: "Science" },
  { nameBn: "ব্যবসায় শিক্ষা", nameEn: "Business Studies" },
  { nameBn: "মানবিক", nameEn: "Humanities" },
];

// Bangladesh SSC/HSC scale (5.00). Percent bands are inclusive.
export const BD_GRADE_SCALE = {
  name: "Bangladesh 5.00",
  items: [
    { minPercent: "80", maxPercent: "100", letter: "A+", point: "5.00", isFail: false },
    { minPercent: "70", maxPercent: "79.99", letter: "A", point: "4.00", isFail: false },
    { minPercent: "60", maxPercent: "69.99", letter: "A-", point: "3.50", isFail: false },
    { minPercent: "50", maxPercent: "59.99", letter: "B", point: "3.00", isFail: false },
    { minPercent: "40", maxPercent: "49.99", letter: "C", point: "2.00", isFail: false },
    { minPercent: "33", maxPercent: "39.99", letter: "D", point: "1.00", isFail: false },
    { minPercent: "0", maxPercent: "32.99", letter: "F", point: "0.00", isFail: true },
  ],
};

export const DEFAULT_FEE_TYPES: { nameBn: string; nameEn: string; frequency: FeeFrequency }[] = [
  { nameBn: "ভর্তি ফি", nameEn: "Admission Fee", frequency: "ONE_TIME" },
  { nameBn: "সেশন ফি", nameEn: "Session Fee", frequency: "ONE_TIME" },
  { nameBn: "মাসিক বেতন", nameEn: "Monthly Tuition", frequency: "MONTHLY" },
  { nameBn: "পরীক্ষা ফি", nameEn: "Exam Fee", frequency: "EXAM" },
];

// Staff leave (T8): the kinds a new school starts with; null days = no yearly limit (decided each
// time). The school changes them on the leave types page. The migration 20261120090000_staff_leave
// gave existing schools the same list.
export const DEFAULT_LEAVE_TYPES: { nameBn: string; nameEn: string; daysPerYear: number | null; sortOrder: number }[] = [
  { nameBn: "নৈমিত্তিক ছুটি", nameEn: "Casual leave", daysPerYear: 20, sortOrder: 1 },
  { nameBn: "অসুস্থতাজনিত ছুটি", nameEn: "Sick leave", daysPerYear: null, sortOrder: 2 },
  { nameBn: "মাতৃত্বকালীন ছুটি", nameEn: "Maternity leave", daysPerYear: null, sortOrder: 3 },
  { nameBn: "বিনা বেতনে ছুটি", nameEn: "Leave without pay", daysPerYear: null, sortOrder: 4 },
  { nameBn: "অন্যান্য ছুটি", nameEn: "Other leave", daysPerYear: null, sortOrder: 5 },
];

export const DEFAULT_SMS_TEMPLATES = [
  {
    key: "ABSENT",
    bodyBn: "প্রিয় অভিভাবক, আজ {date} তারিখে {student_name} ({class}) অনুপস্থিত। - {school_name}",
    bodyEn: "Dear guardian, {student_name} ({class}) is absent today, {date}. - {school_name}",
  },
  {
    // T5.8a: once, on the day a student reaches the school's "absent in a row" limit (daily SMS stop then)
    key: "ABSENT_STREAK",
    bodyBn: "প্রিয় অভিভাবক, {student_name} ({class}) টানা {days} দিন বিদ্যালয়ে অনুপস্থিত। অনুগ্রহ করে দ্রুত বিদ্যালয়ে যোগাযোগ করুন। - {school_name}",
    bodyEn: "Dear guardian, {student_name} ({class}) has been absent {days} school days in a row. Please contact the school soon. - {school_name}",
  },
  {
    key: "RECEIPT",
    bodyBn: "{student_name}-এর {amount} টাকা গৃহীত হয়েছে। রসিদ নং {receipt_no}। - {school_name}",
    bodyEn: "Received Tk {amount} for {student_name}. Receipt {receipt_no}. - {school_name}",
  },
  {
    key: "DUE_REMINDER",
    bodyBn: "{student_name}-এর বকেয়া {amount} টাকা। অনুগ্রহ করে পরিশোধ করুন। - {school_name}",
    bodyEn: "{student_name} has Tk {amount} due. Please pay soon. - {school_name}",
  },
  {
    key: "RESULT",
    bodyBn: "{exam_name}: {student_name} GPA {gpa}, মেধাক্রম {position}। - {school_name}",
    bodyEn: "{exam_name}: {student_name} GPA {gpa}, position {position}. - {school_name}",
  },
  {
    // T4.19: to the school's admins when a teacher asks to enter marks after the deadline
    key: "MARKS_REQUEST",
    bodyBn: "{teacher_name} {exam_name}-এ ({sheet}) নম্বর দেওয়ার অনুমতি চেয়েছেন। পরীক্ষার পেজে মঞ্জুর বা নামঞ্জুর করুন। - {school_name}",
    bodyEn: "{teacher_name} asks to enter marks in {exam_name} ({sheet}). Approve or decline on the exam's page. - {school_name}",
  },
  {
    key: "MARKS_APPROVED",
    bodyBn: "{teacher_name}, {exam_name}-এ ({sheet}) {until} পর্যন্ত নম্বর দেওয়ার অনুমতি দেওয়া হয়েছে। - {school_name}",
    bodyEn: "{teacher_name}, you may enter marks in {exam_name} ({sheet}) until {until}. - {school_name}",
  },
  {
    key: "MARKS_DECLINED",
    bodyBn: "{teacher_name}, {exam_name}-এ ({sheet}) নম্বর দেওয়ার অনুরোধ নামঞ্জুর হয়েছে। {note} - {school_name}",
    bodyEn: "{teacher_name}, your request to enter marks in {exam_name} ({sheet}) was declined. {note} - {school_name}",
  },
  {
    // T8: to the school's admins when a staff member applies for leave; the answer → that person
    key: "LEAVE_REQUEST",
    bodyBn: "{staff_name} {from} থেকে {to} ({leave_days} দিন) {leave_type}-এর আবেদন করেছেন। ছুটির আবেদন পেজে মঞ্জুর বা নামঞ্জুর করুন। - {school_name}",
    bodyEn: "{staff_name} applied for {leave_type} from {from} to {to} ({leave_days} days). Approve or decline on the leave requests page. - {school_name}",
  },
  {
    key: "LEAVE_APPROVED",
    bodyBn: "{staff_name}, আপনার {leave_type} {from} থেকে {to} ({leave_days} দিন) মঞ্জুর হয়েছে। - {school_name}",
    bodyEn: "{staff_name}, your {leave_type} from {from} to {to} ({leave_days} days) is approved. - {school_name}",
  },
  {
    key: "LEAVE_DECLINED",
    bodyBn: "{staff_name}, আপনার {leave_type}-এর আবেদন ({from} থেকে {to}) নামঞ্জুর হয়েছে। {note} - {school_name}",
    bodyEn: "{staff_name}, your {leave_type} request ({from} to {to}) was declined. {note} - {school_name}",
  },
  {
    // T8.6: to the class teacher (no class teacher: the admins) when a guardian applies; the answer → the guardian
    key: "STUDENT_LEAVE_REQUEST",
    bodyBn: "{student_name} ({class}) {from} থেকে {to} ({leave_days} দিন) ছুটির আবেদন এসেছে। ছাত্র-ছাত্রীর ছুটি পেজে মঞ্জুর বা নামঞ্জুর করুন। - {school_name}",
    bodyEn: "Leave application for {student_name} ({class}) from {from} to {to} ({leave_days} days). Approve or decline on the student leave page. - {school_name}",
  },
  {
    key: "STUDENT_LEAVE_APPROVED",
    bodyBn: "{student_name}-এর {from} থেকে {to} ({leave_days} দিন) ছুটি মঞ্জুর হয়েছে। - {school_name}",
    bodyEn: "Leave for {student_name} from {from} to {to} ({leave_days} days) is approved. - {school_name}",
  },
  {
    key: "STUDENT_LEAVE_DECLINED",
    bodyBn: "{student_name}-এর ছুটির আবেদন ({from} থেকে {to}) নামঞ্জুর হয়েছে। {note} - {school_name}",
    bodyEn: "The leave application for {student_name} ({from} to {to}) was declined. {note} - {school_name}",
  },
  {
    // T11.5: a staff member's profile change request → the admins; the answer → them
    key: "PROFILE_REQUEST",
    bodyBn: "{staff_name} প্রোফাইলের {change} বদলের অনুরোধ করেছেন। স্টাফের অনুরোধ পেজে মঞ্জুর বা নামঞ্জুর করুন। - {school_name}",
    bodyEn: "{staff_name} asked to change their {change} in the profile. Approve or decline on the staff requests page. - {school_name}",
  },
  {
    key: "PROFILE_APPROVED",
    bodyBn: "{staff_name}, আপনার প্রোফাইলের {change} বদলের অনুরোধ মঞ্জুর হয়েছে। - {school_name}",
    bodyEn: "{staff_name}, your request to change your {change} is approved. - {school_name}",
  },
  {
    key: "PROFILE_DECLINED",
    bodyBn: "{staff_name}, আপনার প্রোফাইলের {change} বদলের অনুরোধ নামঞ্জুর হয়েছে। {note} - {school_name}",
    bodyEn: "{staff_name}, your request to change your {change} was declined. {note} - {school_name}",
  },
  {
    // a changed salary account → the staff member and the admins (a stolen login can't move a salary quietly)
    key: "BANK_CHANGED",
    bodyBn: "{staff_name}-এর বেতনের ব্যাংক অ্যাকাউন্ট বদলানো হয়েছে ({account})। আপনি না জেনে থাকলে এখনই অফিসে জানান। - {school_name}",
    bodyEn: "The salary bank account of {staff_name} was changed ({account}). If you didn't know, tell the office now. - {school_name}",
  },
  {
    key: "ARRIVED",
    bodyBn: "{student_name} ({class}) আজ {time}-এ স্কুলে পৌঁছেছে। - {school_name}",
    bodyEn: "{student_name} ({class}) reached school today at {time}. - {school_name}",
  },
  {
    key: "DEPARTED",
    bodyBn: "{student_name} ({class}) আজ {time}-এ স্কুল থেকে বের হয়েছে। - {school_name}",
    bodyEn: "{student_name} ({class}) left school today at {time}. - {school_name}",
  },
  {
    key: "OTP",
    bodyBn: "আপনার লগইন কোড {code}। {minutes} মিনিট বৈধ। কাউকে জানাবেন না।",
    bodyEn: "Your login code is {code}. Valid for {minutes} minutes. Do not share it.",
  },
];

/** Shown in the "board" dropdown when creating a school. */
export const EDUCATION_BOARDS = [
  "Dhaka",
  "Rajshahi",
  "Cumilla",
  "Jashore",
  "Chattogram",
  "Barishal",
  "Sylhet",
  "Dinajpur",
  "Mymensingh",
  "Madrasah",
  "Technical",
] as const;
