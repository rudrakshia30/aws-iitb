# Submission steps (deadline: 30 Nov 2026, 11:59 PM IST)

Do these in order. Only the **team leader** submits.

## 1. Redeploy the final version (your teammate, about 5 minutes)
In AWS CloudShell (Sydney region), in the same account as before:
```
cd ~ && rm -rf aws-iitb heritageverse-deploy.zip
```
Then **Actions → Upload file →** `heritageverse-deploy.zip`, then:
```
unzip -o heritageverse-deploy.zip && cd aws-iitb && bash scripts/deploy.sh
```
Wait for `Done! Your live prototype: https://d1vao490ujp7em.cloudfront.net`. The URL stays the same. Open it, switch to हिन्दी and check that the text changes.

## 2. Make the code repository public
The repository is https://github.com/rudrakshia30/aws-iitb (Claude can commit and push it for you, or you can run this in PowerShell from the `aws-iitb` folder):
```
git add -A
git commit -m "Sanjeevika: final hackathon submission"
git push -u origin main
```
Then on GitHub: **Settings → General → Danger Zone → Change visibility → Public** (if it isn't already).

## 3. Record the demo video
Follow `docs/DEMO_VIDEO_SCRIPT.md`. It must be under 3 minutes, saved as `03_Demo_Video_Sanjeevika.mp4`.

## 4. Create the Google Drive folder
1. Go to drive.google.com → **New → New folder** → name it **`Roots & Code – Sanjeevika – Campus to Cloud Hackathon`**.
2. Upload from `aws iitb\SUBMISSION\`:
   - `01_Idea_Brief_Sanjeevika.pdf`
   - `02_Build_Summary_Sanjeevika.pdf`
   - `03_Demo_Video_Sanjeevika.mp4` (your recording)
3. **New → Google Docs** → name it **`00_SUBMISSION_INDEX`** → paste the text from `00_Submission_Index_TEXT.txt` and fill in the blanks (Team ID, teammate's alias, video link).
4. Right-click the folder → **Share → General access → "Anyone with the link" → Viewer** → **Copy link**.
5. **Test it:** open the link in an **Incognito window** (Ctrl+Shift+N). Every file must open without asking you to sign in.

## 5. Submit on Techfest (team leader only)
1. Log in at techfest.org → Competitions → **Campus to Cloud Hackathon sponsored by AWS**.
2. In **Submission Link**, paste the **Google Drive folder link**.
3. Where asked, also paste:
   - **AWS Builder Center alias:** `rudrakshi30` (leader)
   - **Idea:** *Sanjeevika: India's 64 lakh artisans have the skill but not the buyers. Artisans get listed by speaking Hindi; buyers, workshops and AI trip plans bring income straight to them, with zero commission. Built on AWS (Bedrock, Polly, Rekognition, Location Service, Lambda, DynamoDB, S3, CloudFront).*
   - **Live project URL:** `https://d1vao490ujp7em.cloudfront.net/`
4. Submit, and take a screenshot of the confirmation.

## 6. Eligibility (both members)
- [ ] AWS Builder Center profile created and alias claimed (leader: `rudrakshi30`, member: `________`)
- [ ] Student verification (SheerID) completed: Builder Center → banner **Verify**

## 7. After submitting
- **Do not delete** the AWS stack, and don't let the teammate's AWS account close. The URL must stay live until Demo Day (17 Dec).
- Results for the top 35 come by 5 Dec. Practise the Demo Day pitch in `docs/DEMO_DAY_PITCH_AND_QA.md`.
