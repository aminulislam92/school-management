// npm run test:db — the school's public home page (T6.8).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/lib/db";
import { forSchool } from "@/server/db/school-db";
import { NewSchoolInput } from "@/server/super/school-schema";
import { createSchool } from "@/server/super/schools";
import { getFileStore } from "@/server/storage";
import { categoryFor } from "@/server/staff/staff-schema";
import { addMember, moveMember, publicCommittee, removeMember, setCommitteeTitle, setMemberPhoto, updateMember } from "./committee";
import { parseMemberForm } from "./committee-schema";
import { addPhoto, addVideo, albumNames, listPhotos, listVideos, removePhoto, removeVideo, removeVideoCover, setVideoCover, updatePhoto } from "./gallery";
import { parsePhotoMeta, parseVideoForm } from "./gallery-schema";
import { addFacility, listFacilities, moveFacility, parseFacilityForm, removeFacility, setFacilityImage, updateFacility } from "./facilities";
import { isPublicStaffPhoto, parsePeopleForm, savePeopleSettings, sitePeople, siteProfile } from "./site-people";
import { getWebsite, isPublicNoticeFile, addSlide, listSlides, MAX_SLIDES, moveSlide, publicHome, publicNoticeById, publicNotices, siteFooter, siteNav, removeSlide, removeWebsiteImage, saveWebsite, setSlideCaption, setWebsiteImage } from "./website";

const run = Date.now().toString(36);
let S: number;
let actor: number;
let admin: number;
let planId: number;
const sdb = () => forSchool(S);
const NOW = new Date();
const keys: string[] = [];

beforeAll(async () => {
  planId = (await db.plan.create({ data: { name: `WS ${run}`, price: "1", billingCycle: "MONTHLY", maxStudents: 100, features: [] } })).id;
  actor = (await db.user.create({ data: { email: `ws-${run}@x.test` } })).id;
  const r = await createSchool(
    NewSchoolInput.parse({
      code: `ws-${run}`, nameBn: "ওয়েব স্কুল", nameEn: "Web School", eiin: "123456", board: "", levels: ["PRIMARY"], phone: "", email: "", district: "", upazila: "",
      planId: String(planId), trialDays: "30", adminNameEn: "Admin", adminNameBn: "", adminEmail: `ws-${run}@school.test`, adminPhone: "",
    }),
    actor, NOW,
  );
  if (!r.ok) throw new Error("setup");
  S = r.schoolId;
  admin = (await db.user.findFirstOrThrow({ where: { schoolId: S } })).id;
  const n = (title: string, o: object) => db.notice.create({ data: { schoolId: S, title, body: "x", createdById: admin, ...o } });
  await n("public", { audience: "ALL", onWebsite: true, publishedAt: new Date(NOW.getTime() - 60_000), attachmentUrl: `schools/${S}/notices/1-aa.pdf` });
  await n("draft", { audience: "ALL", onWebsite: true, publishedAt: null });
  await n("not on site", { audience: "ALL", onWebsite: false, publishedAt: NOW });
  await n("later", { audience: "ALL", onWebsite: true, publishedAt: new Date(NOW.getTime() + 3_600_000) });
}, 60_000);

afterAll(async () => {
  for (const k of keys) await getFileStore().delete(k).catch(() => {});
  const where = { schoolId: S };
  await db.notice.deleteMany({ where });
  await db.siteSlide.deleteMany({ where });
  await db.committeeMember.deleteMany({ where });
  await db.galleryPhoto.deleteMany({ where });
  await db.galleryVideo.deleteMany({ where });
  await db.facility.deleteMany({ where });
  await db.schoolWebsite.deleteMany({ where });
  await db.auditLog.deleteMany({ where });
  await db.subscription.deleteMany({ where });
  await db.staff.deleteMany({ where });
  await db.userRole.deleteMany({ where: { user: where } });
  await db.user.deleteMany({ where });
  await db.academicSession.deleteMany({ where });
  await db.gradeScaleItem.deleteMany({ where: { gradeScale: where } });
  await db.gradeScale.deleteMany({ where });
  await db.smsTemplate.deleteMany({ where });
  await db.leaveType.deleteMany({ where });
  await db.feeType.deleteMany({ where });
  await db.group.deleteMany({ where });
  await db.schoolClass.deleteMany({ where });
  await db.schoolSetting.deleteMany({ where });
  await db.school.delete({ where: { id: S } });
  await db.user.delete({ where: { id: actor } });
  await db.plan.delete({ where: { id: planId } });
  await db.$disconnect();
});

describe("public home page", () => {
  it("without settings: the school profile, public notices only, counts, staff names", async () => {
    const h = await publicHome(sdb(), S, NOW);
    expect(h.site).toBeNull();
    expect(h.school).toMatchObject({ nameBn: "ওয়েব স্কুল", eiin: "123456" });
    expect(h.notices.map((x) => x.title)).toEqual(["public"]);
    expect(h.stats.classes).toBe(5);
    expect(h.people.teachers[0]).toEqual({ id: expect.any(Number), nameBn: null, nameEn: "Admin", designation: expect.any(String), photo: null, phone: null, subject: null, degree: null });
  });

  it("teachers and staff: grouped, ordered, hidden, photo and phone only when ticked", async () => {
    const head = await db.staff.findFirstOrThrow({ where: { schoolId: S } });
    const mk = (nameEn: string, designation: string, phone: string) =>
      db.staff.create({ data: { schoolId: S, nameEn, designation, phone, category: categoryFor(designation), photoUrl: `schools/${S}/staff/${nameEn}-ab.jpg` } });
    const guard = await mk("Guard One", "Night Guard", "01711000001");
    const teacher = await mk("Teacher Two", "Assistant Teacher", "01711000002");
    expect([guard.category, teacher.category]).toEqual(["STAFF", "TEACHER"]);
    let p = await sitePeople(sdb());
    expect(p.teachers.map((x) => x.nameEn)).toEqual(["Admin", "Teacher Two"]);
    expect(p.staff.map((x) => x.nameEn)).toEqual(["Guard One"]);
    expect(p.teachers[1]).toMatchObject({ photo: null, phone: null, subject: null, degree: null });
    expect(await isPublicStaffPhoto(S, teacher.photoUrl!)).toBe(false);

    const f = new FormData();
    for (const [x, o] of [[head, "5"], [teacher, "1"], [guard, "0"]] as const) { f.append("id", String(x.id)); f.set(`order:${x.id}`, o); f.set(`web:${x.id}`, "on"); f.set(`cat:${x.id}`, x.category); }
    f.set(`photo:${teacher.id}`, "on");
    f.set(`phone:${teacher.id}`, "on");
    f.delete(`web:${guard.id}`);
    expect(await savePeopleSettings(sdb(), S, parsePeopleForm(f), admin)).toEqual({ changed: 3 });
    p = await sitePeople(sdb());
    expect(p.teachers.map((x) => x.nameEn)).toEqual(["Teacher Two", "Admin"]);
    expect(p.teachers[0]).toMatchObject({ photo: teacher.photoUrl, phone: "01711000002" });
    expect(p.staff).toEqual([]);
    expect(p.counts).toEqual({ teachers: 2, staff: 0 });
    expect(await isPublicStaffPhoto(S, teacher.photoUrl!)).toBe(true);
    expect(await isPublicStaffPhoto(S, guard.photoUrl!)).toBe(false);
    expect(await savePeopleSettings(sdb(), S, parsePeopleForm(f), admin)).toEqual({ changed: 0 }); // nothing new
    expect((await siteNav(S, NOW)).teachers).toBe(true);
    await db.auditLog.deleteMany({ where: { schoolId: S, entity: "Staff" } });
    await db.staff.deleteMany({ where: { id: { in: [guard.id, teacher.id] } } });
  });

  it("a teacher's page (T11.6): only someone on the website; their work, no personal details", async () => {
    const t = await db.staff.create({
      data: {
        schoolId: S, nameEn: "Profile Teacher", designation: "সিনিয়র শিক্ষক", phone: "01711000061", category: "TEACHER", joiningDate: new Date("2012-03-01"),
        fatherName: "আব্দুল করিম", nid: "1234567890", dateOfBirth: new Date("1980-01-01"), presentAddress: "মিরপুর", bankName: "সোনালী ব্যাংক",
        educations: { create: [{ schoolId: S, exam: "SSC", institution: "জিলা স্কুল", year: 1996, resultKind: "DIVISION", result: "1" }, { schoolId: S, exam: "স্নাতক (সম্মান)", subject: "গণিত", institution: "আনন্দ মোহন কলেজ", year: 2002, resultKind: "CLASS", result: "2" }] },
        trainings: { create: [{ schoolId: S, title: "সৃজনশীল প্রশ্ন", organizer: "মাউশি", fromDate: new Date("2015-05-01"), days: 3 }] },
      },
    });
    // the card (T11.6): the latest exam passed, with its subject, when no qualification is written
    expect((await sitePeople(sdb())).teachers.find((x) => x.id === t.id)?.degree).toBe("স্নাতক (সম্মান), গণিত");
    const p = await siteProfile(sdb(), t.id);
    expect(p).toMatchObject({ nameEn: "Profile Teacher", teacher: true, since: 2012, photo: null, phone: null, teaching: [] });
    expect(p!.educations.map((e) => e.exam)).toEqual(["স্নাতক (সম্মান)", "SSC"]); // newest first
    expect(p!.trainings).toEqual([{ id: expect.any(Number), title: "সৃজনশীল প্রশ্ন", organizer: "মাউশি", year: 2015, days: 3 }]);
    const shown = JSON.stringify(p);
    for (const secret of ["আব্দুল করিম", "1234567890", "মিরপুর", "সোনালী", "result", "01711000061"]) expect([secret, shown.includes(secret)]).toEqual([secret, false]);
    expect(await siteProfile(forSchool(S + 1_000_000), t.id)).toBeNull(); // another school's site
    await db.staff.update({ where: { id: t.id }, data: { onWebsite: false } });
    expect(await siteProfile(sdb(), t.id)).toBeNull();
    await db.staff.update({ where: { id: t.id }, data: { onWebsite: true, isActive: false } });
    expect(await siteProfile(sdb(), t.id)).toBeNull();
  });

  it("the committee: added in order, edited, moved, photo public and replaced, phone only when ticked, removed", async () => {
    const add = (name: string, post: string, phone = "", showPhone = false) => {
      const f = new FormData();
      f.set("name", name); f.set("post", post); f.set("phone", phone); if (showPhone) f.set("showPhone", "on");
      const r = parseMemberForm(f);
      if (!r.success) throw new Error(JSON.stringify(r.error.issues));
      return addMember(sdb(), S, r.data, admin);
    };
    const bad = new FormData(); bad.set("name", "ক"); bad.set("post", ""); bad.set("phone", "123");
    const r0 = parseMemberForm(bad);
    expect(r0.success ? [] : r0.error.issues.map((i) => i.message)).toEqual(["name", "post", "phone"]);
    const a = await add("আলহাজ্ব আব্দুল করিম", "সভাপতি", "০১৭১২৩৪৫৬৭৮", true);
    const b = await add("রহিমা বেগম", "অভিভাবক সদস্য", "01812345678");
    if (!a.ok || !b.ok) throw new Error("add");
    let c = await publicCommittee(sdb());
    expect(c.members.map((m) => [m.name, m.phone])).toEqual([["আলহাজ্ব আব্দুল করিম", "01712345678"], ["রহিমা বেগম", null]]);
    await moveMember(sdb(), S, b.id, -1, admin);
    const more = { qualification: "স্নাতক (বিএ)", occupation: "ব্যবসা", presentAddress: "মেলান্দহ, জামালপুর", permanentAddress: "মেলান্দহ, জামালপুর", showAddress: false };
    await updateMember(sdb(), S, a.id, { name: "আব্দুল করিম", post: "সভাপতি", phone: null, showPhone: true, ...more }, admin);
    const png = await sharp({ create: { width: 800, height: 800, channels: 3, background: "#456" } }).png().toBuffer();
    const p1 = await setMemberPhoto(sdb(), S, b.id, png, admin);
    const p2 = await setMemberPhoto(sdb(), S, b.id, png, admin);
    if (!p1.ok || !p2.ok) throw new Error("photo");
    keys.push(p2.key);
    expect(p2.key).toMatch(new RegExp(`^schools/${S}/site-member-[a-f0-9]+\\.webp$`));
    expect(await getFileStore().get(p1.key)).toBeNull(); // the old one went
    await setCommitteeTitle(sdb(), S, "  গভর্নিং   বডি ", admin);
    c = await publicCommittee(sdb());
    expect(c).toEqual({ title: "গভর্নিং বডি", members: [
      { id: b.id, name: "রহিমা বেগম", post: "অভিভাবক সদস্য", photo: p2.key, phone: null, qualification: null, occupation: null, presentAddress: null, permanentAddress: null },
      // the addresses only when ticked; education and occupation always
      { id: a.id, name: "আব্দুল করিম", post: "সভাপতি", photo: null, phone: null, qualification: "স্নাতক (বিএ)", occupation: "ব্যবসা", presentAddress: null, permanentAddress: null },
    ] });
    await updateMember(sdb(), S, a.id, { name: "আব্দুল করিম", post: "সভাপতি", phone: null, showPhone: true, ...more, showAddress: true }, admin);
    expect((await publicCommittee(sdb())).members[1]).toMatchObject({ presentAddress: "মেলান্দহ, জামালপুর", permanentAddress: "মেলান্দহ, জামালপুর" });
    // the form: "same as present" copies it; too long is refused
    const f = new FormData();
    f.set("name", "করিম"); f.set("post", "সদস্য"); f.set("phone", ""); f.set("presentAddress", "  বাড়ি  ১২,  মিরপুর "); f.set("sameAddress", "on"); f.set("occupation", "ক".repeat(81));
    const pf = parseMemberForm(f);
    expect(pf.success ? null : pf.error.issues.map((i) => [i.path[0], i.message])).toEqual([["occupation", "occupation"]]);
    f.set("occupation", "");
    const ok = parseMemberForm(f);
    expect(ok.success && [ok.data.presentAddress, ok.data.permanentAddress, ok.data.occupation, ok.data.showAddress]).toEqual(["বাড়ি ১২, মিরপুর", "বাড়ি ১২, মিরপুর", null, false]);
    expect((await siteNav(S, NOW)).committee).toBe(true);
    expect((await publicHome(sdb(), S, NOW)).committee.members).toHaveLength(2);
    await removeMember(sdb(), S, b.id, admin);
    expect(await getFileStore().get(p2.key)).toBeNull();
    await removeMember(sdb(), S, a.id, admin);
    expect((await siteNav(S, NOW)).committee).toBe(false);
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "CommitteeMember" } })).toBe(2 + 1 + 1 + 1 + 2 + 2); // + the address shown
  });

  it("the gallery: photos kept whole + thumbnail, newest first, edited, removed; YouTube videos once each", async () => {
    const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#386" } }).png().toBuffer();
    const meta = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return parsePhotoMeta(f).data!; };
    const a = await addPhoto(sdb(), S, await png(2400, 1200), meta({ album: "ক্রীড়া ২০২৬", takenOn: "2026-02-10", caption: "" }), admin);
    const b = await addPhoto(sdb(), S, await png(800, 1000), meta({ album: "", takenOn: "2026-03-01", caption: "বিজ্ঞান মেলা" }), admin);
    if (!a.ok || !b.ok) throw new Error("photo");
    const photos = await listPhotos(sdb());
    expect(photos.map((p) => p.caption)).toEqual(["বিজ্ঞান মেলা", null]); // newest day first
    keys.push(...photos.flatMap((p) => [p.imageUrl, p.thumbUrl]));
    expect(photos[1].imageUrl).toMatch(new RegExp(`^schools/${S}/site-gallery-[a-f0-9]+\\.webp$`));
    expect(await sharp((await getFileStore().get(photos[1].imageUrl))!).metadata()).toMatchObject({ width: 1600, height: 800, format: "webp" }); // whole, shrunk
    expect(await sharp((await getFileStore().get(photos[1].thumbUrl))!).metadata()).toMatchObject({ width: 600, height: 450 });
    expect(await albumNames(sdb())).toEqual(["ক্রীড়া ২০২৬"]);
    await updatePhoto(sdb(), S, photos[1].id, meta({ caption: "দৌড়", album: "ক্রীড়া ২০২৬", takenOn: "" }), admin);
    expect((await listPhotos(sdb()))[1]).toMatchObject({ caption: "দৌড়", takenOn: new Date("2026-02-10") }); // an empty date keeps the old one

    const v = (link: string, title: string, vertical = false) => { const f = new FormData(); f.set("link", link); f.set("title", title); f.set("takenOn", ""); if (vertical) f.set("vertical", "on"); return parseVideoForm(f).data!; };
    expect(await addVideo(sdb(), S, v("https://youtu.be/dQw4w9WgXcQ", "বার্ষিক ক্রীড়া"), admin)).toMatchObject({ ok: true });
    expect(await addVideo(sdb(), S, v("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "আবার"), admin)).toEqual({ ok: false, error: "duplicate" });
    // T26.2: a Facebook reel (tall by itself) and a page's video (tall only when ticked); the same video twice is refused
    const reel = await addVideo(sdb(), S, v("https://m.facebook.com/reel/1234567890123456/?mibextid=x", "রিল"), admin);
    expect(await addVideo(sdb(), S, v("https://www.facebook.com/reel/1234567890123456", "আবার"), admin)).toEqual({ ok: false, error: "duplicate" });
    expect(await addVideo(sdb(), S, v("https://www.facebook.com/school/videos/987654321098765", "পুরস্কার", true), admin)).toMatchObject({ ok: true });
    const fb = (await listVideos(sdb())).filter((x) => x.provider === "facebook");
    expect(fb.map((x) => ({ fbUrl: x.fbUrl, vertical: x.vertical, youtubeId: x.youtubeId }))).toEqual([
      { fbUrl: "https://www.facebook.com/school/videos/987654321098765/", vertical: true, youtubeId: null },
      { fbUrl: "https://www.facebook.com/reel/1234567890123456", vertical: true, youtubeId: null },
    ]);
    // T26.3: a cover — whole, public WebP; a new one replaces the old file; taking it off removes the file
    if (!reel.ok) throw new Error("reel");
    const tall = await sharp({ create: { width: 1080, height: 1920, channels: 3, background: "#36c" } }).png().toBuffer();
    const c1 = await setVideoCover(sdb(), S, reel.id, tall, admin);
    const c2 = await setVideoCover(sdb(), S, reel.id, tall, admin);
    if (!c1.ok || !c2.ok) throw new Error("cover");
    expect(c2.key).toMatch(new RegExp(`^schools/${S}/site-video-[a-f0-9]+\\.webp$`));
    expect(await getFileStore().get(c1.key)).toBeNull();
    expect(await sharp((await getFileStore().get(c2.key))!).metadata()).toMatchObject({ width: 720, height: 1280 });
    await removeVideoCover(sdb(), S, reel.id, admin);
    expect(await getFileStore().get(c2.key)).toBeNull();
    expect((await listVideos(sdb())).find((x) => x.id === reel.id)?.coverUrl).toBeNull();
    const home = await publicHome(sdb(), S, NOW);
    expect(home.gallery.counts).toEqual({ photos: 2, videos: 3 });
    expect((await siteNav(S, NOW)).gallery).toBe(true);

    const old = photos[0];
    await removePhoto(sdb(), S, old.id, admin);
    expect(await getFileStore().get(old.thumbUrl)).toBeNull();
    for (const p of await listPhotos(sdb())) await removePhoto(sdb(), S, p.id, admin);
    for (const x of await listVideos(sdb())) await removeVideo(sdb(), S, x.id, admin);
    expect((await siteNav(S, NOW)).gallery).toBe(false);
  });

  it("facilities: added in order, edited, moved, a public 4:3 picture, removed", async () => {
    const input = (name: string, description = "") => { const f = new FormData(); f.set("name", name); f.set("description", description); return parseFacilityForm(f); };
    const bad = input("ক");
    expect(bad.success ? [] : bad.error.issues.map((i) => i.message)).toEqual(["name"]);
    const a = await addFacility(sdb(), S, input("খেলার মাঠ", "বড় মাঠ").data!, admin);
    const b = await addFacility(sdb(), S, input("বিজ্ঞানাগার").data!, admin);
    if (!a.ok || !b.ok) throw new Error("add");
    await moveFacility(sdb(), S, b.id, -1, admin);
    await updateFacility(sdb(), S, a.id, input("খেলার মাঠ", "  ").data!, admin);
    const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#2a6" } }).png().toBuffer();
    const img = await setFacilityImage(sdb(), S, a.id, png, admin);
    if (!img.ok) throw new Error("image");
    keys.push(img.key);
    expect(img.key).toMatch(new RegExp(`^schools/${S}/site-facility-[a-f0-9]+\\.webp$`));
    expect(await sharp((await getFileStore().get(img.key))!).metadata()).toMatchObject({ width: 1200, height: 900 });
    expect(await listFacilities(sdb())).toEqual([
      { id: b.id, name: "বিজ্ঞানাগার", description: null, imageUrl: null },
      { id: a.id, name: "খেলার মাঠ", description: null, imageUrl: img.key },
    ]);
    expect((await siteNav(S, NOW)).facilities).toBe(true);
    expect((await publicHome(sdb(), S, NOW)).facilities).toHaveLength(2);
    await removeFacility(sdb(), S, a.id, admin);
    expect(await getFileStore().get(img.key)).toBeNull();
    await removeFacility(sdb(), S, b.id, admin);
    expect((await siteNav(S, NOW)).facilities).toBe(false);
  });

  it("the menu and headline strip: public notices only (new within a week), links only where there is something", async () => {
    const nav = await siteNav(S, NOW);
    expect(nav.headlines).toEqual([{ id: expect.any(Number), title: "public", isNew: true }]);
    expect(nav).toMatchObject({ messages: false, teachers: true, admission: false });
    expect((await siteNav(S, new Date(NOW.getTime() + 8 * 24 * 3600_000))).headlines.map((h) => [h.title, h.isNew])).toEqual([["later", false], ["public", false]]);
  });

  it("the footer before any website settings: the school's board, empty fields", async () => {
    await db.school.update({ where: { id: S }, data: { board: "Jashore" } });
    expect(await siteFooter(S)).toMatchObject({ board: "Jashore", officeHours: null, mapQuery: null }); // nothing saved yet
  });

  it("the notices page: public ones only, a page at a time", async () => {
    expect(await publicNotices(sdb(), NOW, 1)).toMatchObject({ total: 1, pages: 1, rows: [{ title: "public" }] });
    const later = new Date(NOW.getTime() + 2 * 3_600_000);
    expect((await publicNotices(sdb(), later, 1, 1)).rows.map((r) => r.title)).toEqual(["later"]);
    expect(await publicNotices(sdb(), later, 2, 1)).toMatchObject({ total: 2, pages: 2, rows: [{ title: "public" }] });
  });

  it("saves the words and colour (created once, then changed), audited", async () => {
    const input = { theme: "navy", tagline: "আলো", about: "পরিচিতি", foundedYear: 1990, headName: "রহিম", headTitle: null, headMessage: "বাণী", chairName: "করিম", chairTitle: "সভাপতি, ম্যানেজিং কমিটি", chairMessage: "সভাপতির বাণী", officeHours: "রবি–বৃহস্পতি, ৯টা–৪টা", mapQuery: "23.21,90.05", facebookUrl: "https://facebook.com/webschool", youtubeUrl: null, showTeachers: false, showStats: true };
    await saveWebsite(sdb(), S, input, admin);
    await saveWebsite(sdb(), S, { ...input, theme: "teal" }, admin);
    expect(await db.schoolWebsite.count({ where: { schoolId: S } })).toBe(1);
    expect(await getWebsite(sdb())).toMatchObject({ theme: "teal", foundedYear: 1990, showTeachers: false, chairName: "করিম", chairMessage: "সভাপতির বাণী" });
    expect(await siteFooter(S)).toMatchObject({ officeHours: "রবি–বৃহস্পতি, ৯টা–৪টা", mapQuery: "23.21,90.05", facebookUrl: "https://facebook.com/webschool", youtubeUrl: null });
    expect(await db.auditLog.findFirst({ where: { schoolId: S, entity: "SchoolWebsite", action: "UPDATE" }, orderBy: { id: "desc" } })).toMatchObject({ before: { theme: "navy" }, after: { theme: "teal" } });
  });

  it("the slider: 5:2 JPEGs with public names, at most MAX_SLIDES (9), in order, moved, captioned, removed", async () => {
    const png = (c: string) => sharp({ create: { width: 1600, height: 1200, channels: 3, background: c } }).png().toBuffer();
    const added: string[] = [];
    for (let i = 0; i < MAX_SLIDES; i++) {
      const r = await addSlide(sdb(), S, await png(`#0a${i}`), admin);
      if (!r.ok) throw new Error("upload");
      keys.push(r.key);
      added.push(r.key);
    }
    expect(added[0]).toMatch(new RegExp(`^schools/${S}/site-slide-[a-f0-9]+\\.webp$`));
    expect(await sharp((await getFileStore().get(added[0]))!).metadata()).toMatchObject({ width: 2000, height: 800, format: "webp" });
    expect(await addSlide(sdb(), S, await png("#000"), admin)).toEqual({ ok: false, error: "tooMany" });
    let list = await listSlides(sdb());
    expect(list.map((x) => x.imageUrl)).toEqual(added);
    await moveSlide(sdb(), S, list[2].id, -1, admin);
    await moveSlide(sdb(), S, list[0].id, -1, admin); // already first: nothing
    list = await listSlides(sdb());
    expect(list.map((x) => x.imageUrl).slice(0, 3)).toEqual([added[0], added[2], added[1]]);
    await setSlideCaption(sdb(), S, list[0].id, "  বার্ষিক   ক্রীড়া ", admin);
    await removeSlide(sdb(), S, list[5].id, admin);
    expect(await getFileStore().get(added[5])).toBeNull();
    const home = await publicHome(sdb(), S, NOW);
    expect(home.slides).toHaveLength(MAX_SLIDES - 1);
    expect(home.slides[0]).toMatchObject({ imageUrl: added[0], caption: "বার্ষিক ক্রীড়া" });
    expect(await db.auditLog.count({ where: { schoolId: S, entity: "SiteSlide" } })).toBe(MAX_SLIDES + 1 + 1 + 1);
    for (const x of await listSlides(sdb())) await removeSlide(sdb(), S, x.id, admin);
  });

  it("the president's photo: 3:4 with a public name, beside the head's", async () => {
    const png = await sharp({ create: { width: 900, height: 900, channels: 3, background: "#357" } }).png().toBuffer();
    const r = await setWebsiteImage(sdb(), S, "chair", png, admin);
    if (!r.ok) throw new Error("upload");
    keys.push(r.key);
    expect(r.key).toMatch(new RegExp(`^schools/${S}/site-chair-[a-f0-9]+\\.webp$`));
    const meta = await sharp((await getFileStore().get(r.key))!).metadata();
    expect(meta.width! / meta.height!).toBeCloseTo(3 / 4, 1);
    expect(await getWebsite(sdb())).toMatchObject({ chairPhotoUrl: r.key, headPhotoUrl: null });
    expect((await publicHome(sdb(), S, NOW)).site).toMatchObject({ chairName: "করিম", chairPhotoUrl: r.key });
    await removeWebsiteImage(sdb(), S, "chair", admin);
    expect((await getWebsite(sdb()))?.chairPhotoUrl).toBeNull();
  });

  it("a notice page and its PDF are public only while it is on the website and out", async () => {
    const [pub, draft, off] = await Promise.all(["public", "draft", "not on site"].map((t) => db.notice.findFirstOrThrow({ where: { schoolId: S, title: t } })));
    expect(await publicNoticeById(sdb(), pub.id, NOW)).toMatchObject({ title: "public" });
    expect(await publicNoticeById(sdb(), draft.id, NOW)).toBeNull();
    expect(await publicNoticeById(sdb(), off.id, NOW)).toBeNull();
    expect(await isPublicNoticeFile(S, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(true);
    expect(await isPublicNoticeFile(S + 1, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(false);
    await db.notice.update({ where: { id: pub.id }, data: { onWebsite: false } });
    expect(await isPublicNoticeFile(S, `schools/${S}/notices/1-aa.pdf`, NOW)).toBe(false);
  });
});
