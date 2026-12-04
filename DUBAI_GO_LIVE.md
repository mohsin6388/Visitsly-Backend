# Dubai (UAE) Go-Live Checklist

Ye file repo ke root me rakho. Isme wo sab hai jo Dubai customers lene se pehle karna hai.
Code ka kaam ho chuka hai, yahan sirf **setup aur approvals** hain.

## 1. Env (production server par, git me nahi)

| Variable                                                   | Value                   | Note                                                          |
| ---------------------------------------------------------- | ----------------------- | ------------------------------------------------------------- |
| `NODE_ENV`                                                 | `production`            |                                                               |
| `TAX_RATE_AED`                                             | `0` ya `0.05`           | **0.05 tabhi jab VAT-registered ho (CA se confirm)**          |
| `AE_TAX_MODE`                                              | `vat`                   | `reverse_charge` ya `none` bhi ho sakta hai (CA batayega)     |
| `INVOICE_AE_COMPANY_NAME`                                  | company ka naam         |                                                               |
| `INVOICE_AE_ADDRESS`                                       | address                 |                                                               |
| `INVOICE_AE_EMAIL`, `INVOICE_AE_PHONE`                     | billing contact         |                                                               |
| `INVOICE_AE_TRN`                                           | 15 digit TRN            | **TRN milne ke baad hi**                                      |
| `INVOICE_ARABIC_FONT`                                      | font file ka path       | Noto Naskh Arabic, server par rakho                           |
| `SEND_WINDOW_AE`                                           | `09:00-18:00`           | UAE leads ko marketing sirf is window me                      |
| `ADGUARD_ENFORCE`                                          | `false` -> `true`       | `true` tabhi jab saari Dubai properties me permit + expiry ho |
| `RAZORPAY_INTL_ENABLED`                                    | `false` -> `true`       | `true` tabhi jab Razorpay International Payments approve ho   |
| `VOICE_UAE_ENABLED`                                        | `false`                 | Lawyer clear kare tab hi `true`                               |
| `VOICE_UAE_CALL_HOURS`                                     | `9-18`                  |                                                               |
| `DNCR_API_URL`, `DNCR_API_KEY`                             | provider se             | UAE calling ke liye                                           |
| `DLD_FEE_PCT`, `DLD_ADMIN_FEE`, `OQOOD_FEE`, `TRUSTEE_FEE` | DLD ki official list se | Cost sheet ke numbers, verify karo                            |
| `AGENT_COMMISSION_PCT`, `COMMISSION_VAT_PCT`               | `2`, `5`                |                                                               |
| `PRIVACY_URL`, `TERMS_URL`                                 | asli links              |                                                               |
| `DELETE_GRACE_DAYS`                                        | `30`                    | Account delete ke baad purge                                  |
| `PORTAL_WEBHOOK_RATE_MAX`                                  | `600`                   |                                                               |
| `META_WHATSAPP_APP_SECRET`                                 | Meta app secret         | **Zaroori**, nahi to webhook signature check skip hota hai    |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                  | lambe random (64+)      | Default mat rakho                                             |

Env badalne ke baad service **restart** karo.

## 2. Payments (Razorpay)

- International Payments ke liye Razorpay dashboard me apply karo. Iske bina AED plan nahi banta.
- Test aur live mode ke **plan IDs alag** hote hain. Plan IDs MongoDB (`razorpayplans`) me cache hote hain.
  Live server par test keys mat lagao. Test ke liye alag staging ya local database use karo.
- `RAZORPAY_WEBHOOK_SECRET` us mode se match karna chahiye jis mode ki key chal rahi hai.
- Test key ka secret kabhi chat ya git me share ho gaya ho to dashboard se regenerate karo.

## 3. Tax / CA (jab tak ye na ho, asli Dubai customer se paise mat lo)

- [ ] UAE VAT registration chahiye ya nahi (India se bill karne par)
- [ ] TRN mil gaya
- [ ] B2B customers par reverse charge lagega ya nahi
- [ ] E-invoicing kab lagu hogi (UAE me phased rollout)
- [ ] India side par export of services ka treatment

## 4. Calling (UAE)

- UAE calling **OFF** rakho jab tak lawyer clear na kare.
- Plivo UAE number aur KYC ke liye apply karo (company licence par registered number chahiye).
- DNCR check live karo.
- Platform admin se org par `callingApproval` on karna padega.
- Recording ho to recording notice zaroori hai.

## 5. WhatsApp

- Meta Business verification
- Marketing message templates ka approval (Arabic + English)
- Marketing messages sirf consent wale contacts ko, aur sirf send window me

## 6. Real estate compliance (Dubai)

- Har listing par valid **Trakheesi permit number** chahiye. Property form me permit + expiry bharo.
- Broker ka **BRN** (Team page) aur company ka **ORN** (Company settings) bharo.
- Bot ko kabhi booking fee broker ke account me nahi maangna. Payment sirf developer ke registered escrow me.
- Returns ka koi wada nahi.

## 7. Lawyer se confirm karo

- [ ] Consent wording (form + signup)
- [ ] Unverified imported contacts par marketing
- [ ] Telemarketing / AI calling approval
- [ ] PDPL: data India me store hota hai, cross-border transfer ka wording
- [ ] Privacy policy aur Terms

## 8. Portals (Property Finder / Bayut / Dubizzle)

- Webhook access sirf approved partners ko milta hai. Account manager se poochho.
- Webhook ka secret Lead Sources page se banta hai (sirf ek baar dikhta hai).
- Asli lead emails ya payload mil jaye to parser/mapper match karwa lo.

## 9. Launch se pehle test

- [ ] India: signup, GST invoice, chat, campaign, 99acres lead, purana quote
- [ ] Dubai test org: AED signup, TRN save, permit save, cost sheet, portal email lead, Arabic chat (RTL)
- [ ] MongoDB daily backup on
- [ ] Uptime monitor on
