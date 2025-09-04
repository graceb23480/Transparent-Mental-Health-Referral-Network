# 🌍 Transparent Mental Health Referral Network

Welcome to a decentralized, transparent platform built on the Stacks blockchain using Clarity smart contracts! This Web3 project addresses the global mental health crisis by connecting victims of trauma, abuse, or crises with verified counselors worldwide. It ensures transparency in referrals, verifies professional credentials immutably, and incentivizes participation while protecting user privacy through pseudonymous interactions. No centralized authority controls the data—everything is on-chain for accountability and trust.

## ✨ Features
🔒 Pseudonymous user registration for victims seeking help  
✅ Counselor verification with immutable credential storage  
🌐 Global referral matching based on needs, location, and expertise  
💰 Token-based incentives for counselors and referrers  
📊 Transparent review and rating system for accountability  
⚖️ Dispute resolution for mismatched referrals  
🔄 Governance for community-driven updates  
🛡️ Privacy-focused data handling (e.g., hashed personal info)  
📈 Analytics for tracking global mental health trends (aggregated, anonymized)  

## 🛠 How It Works
This system leverages 8 Clarity smart contracts to create a secure, decentralized ecosystem. Victims can seek help anonymously, counselors get verified and rewarded, and the community ensures quality through governance.

**For Victims/Users:**
- Register pseudonymously via the UserRegistry contract.
- Submit a referral request with details like issue type, preferred language, and location (hashed for privacy).
- The ReferralMatcher contract connects you to a verified counselor.
- After sessions, leave anonymized feedback via the ReviewSystem contract.

**For Counselors:**
- Submit credentials (e.g., licenses, certifications) to the CounselorVerifier contract for on-chain validation.
- Get listed in the CounselorRegistry.
- Accept referrals and earn tokens from the IncentiveToken contract.
- Build reputation through ratings.

**For Verifiers/Community:**
- Use the CredentialChecker contract to confirm a counselor's qualifications.
- Participate in governance votes via the GovernanceDAO contract to update rules or resolve disputes.
- Donate to the FundingPool contract to support low-income victims.

**Technical Flow:**
1. A user calls `register-user` in UserRegistry with hashed details.
2. A counselor calls `verify-credentials` in CounselorVerifier, storing proof hashes.
3. Referral requests trigger `match-referral` in ReferralMatcher, linking parties.
4. Post-interaction, tokens are distributed via IncentiveToken.
5. Reviews are submitted to ReviewSystem, affecting ratings.
6. Disputes are handled in DisputeResolver.
7. Governance proposals in GovernanceDAO allow upgrades.
8. Aggregated data is queried from AnalyticsAggregator for insights.

## 📂 Smart Contracts (Written in Clarity)
This project involves 8 interconnected smart contracts for modularity and security:
1. **UserRegistry.clar**: Handles pseudonymous user registration and profile management.
2. **CounselorRegistry.clar**: Stores verified counselor profiles and availability.
3. **CounselorVerifier.clar**: Verifies and stores credential hashes (e.g., diplomas, licenses) immutably.
4. **ReferralMatcher.clar**: Matches users to counselors based on criteria like expertise and location.
5. **IncentiveToken.clar**: Manages SIP-10 compliant tokens for rewards and payments.
6. **ReviewSystem.clar**: Collects and aggregates anonymized feedback and ratings.
7. **DisputeResolver.clar**: Allows arbitration for referral issues with community voting.
8. **GovernanceDAO.clar**: Enables token holders to propose and vote on system changes.
9. **FundingPool.clar**: (Bonus) Manages donations and subsidies for accessible support.
10. **AnalyticsAggregator.clar**: (Bonus) Provides anonymized stats for research and impact tracking.

To deploy: Use the Stacks CLI to deploy each contract, then interact via the Stacks Wallet or custom dApp frontend.

## 🚀 Getting Started
- Install Clarity tools: `cargo install clarity-repl`.
- Clone the repo and deploy contracts to Stacks testnet.
- Build a simple frontend (e.g., with React) to interact with the contracts.

This project solves real-world access barriers in mental health by decentralizing trust, reducing stigma through anonymity, and ensuring global scalability. Let's build a supportive world! 🌟