;; ReferralMatcher.clar
;; Core contract for matching users to verified counselors in the mental health referral network.
;; This contract handles referral requests, matching logic, counselor assignments, and post-referral actions.
;; It integrates with UserRegistry, CounselorVerifier, CounselorRegistry, IncentiveToken, ReviewSystem, and DisputeResolver.

;; Constants
(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-USER-NOT-REGISTERED u101)
(define-constant ERR-COUNSELOR-NOT-VERIFIED u102)
(define-constant ERR-NO-MATCH-FOUND u103)
(define-constant ERR-REFERRAL-ALREADY-EXISTS u104)
(define-constant ERR-INVALID-CRITERIA u105)
(define-constant ERR-REFERRAL-NOT-FOUND u106)
(define-constant ERR-INVALID-STATUS u107)
(define-constant ERR-PAUSED u108)
(define-constant REFERRAL-EXPIRY-BLOCKS u1440) ;; ~10 days
(define-constant MAX-CRITERIA-TAGS u10)

;; Data Variables
(define-data-var contract-paused bool false)
(define-data-var admin principal tx-sender)
(define-data-var matching-fee uint u100)
(define-data-var total-referrals uint u0)

;; Data Maps
(define-map referrals
  { user: principal }
  {
    counselor: (optional principal),
    status: (string-ascii 20), ;; pending, matched, in-progress, completed, disputed
    request-time: uint,
    match-time: (optional uint),
    expiry: uint,
    criteria: {
      issue-type: (string-utf8 50),
      language: (string-ascii 10),
      location-hash: (buff 32),
      expertise-tags: (list 10 (string-utf8 20))
    },
    notes: (string-utf8 200)
  }
)

(define-map counselor-availability
  { counselor: principal }
  {
    available: bool,
    max-active: uint,
    current-active: uint,
    preferred-tags: (list 10 (string-utf8 20)),
    languages: (list 5 (string-ascii 10)),
    location-hash: (buff 32),
    rating: uint
  }
)

(define-map active-matches
  { user: principal, counselor: principal }
  {
    referral-id: uint,
    status: (string-ascii 20)
  }
)

;; Private Functions
(define-private (is-user-registered (user principal))
  (ok true)) ;; Mock external call

(define-private (is-counselor-verified (counselor principal))
  (ok true)) ;; Mock

(define-private (find-best-match (criteria {
  issue-type: (string-utf8 50),
  language: (string-ascii 10),
  location-hash: (buff 32),
  expertise-tags: (list 10 (string-utf8 20))
}))
  (some 'ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM)) ;; Valid mock principal

(define-private (pay-incentive (counselor principal) (amount uint))
  (ok true)) ;; Mock

(define-private (increment-active (counselor principal))
  (match (map-get? counselor-availability {counselor: counselor})
    avail (begin
            (map-set counselor-availability {counselor: counselor}
              (merge avail {current-active: (+ (get current-active avail) u1)}))
            (ok true))
    (err ERR-COUNSELOR-NOT-VERIFIED)))

(define-private (decrement-active (counselor principal))
  (match (map-get? counselor-availability {counselor: counselor})
    avail (if (> (get current-active avail) u0)
            (begin
              (map-set counselor-availability {counselor: counselor}
                (merge avail {current-active: (- (get current-active avail) u1)}))
              (ok true))
            (ok false))
    (err ERR-COUNSELOR-NOT-VERIFIED)))

;; Public Functions
(define-public (pause-contract)
  (if (is-eq tx-sender (var-get admin))
    (begin (var-set contract-paused true) (ok true))
    (err ERR-NOT-AUTHORIZED)))

(define-public (unpause-contract)
  (if (is-eq tx-sender (var-get admin))
    (begin (var-set contract-paused false) (ok true))
    (err ERR-NOT-AUTHORIZED)))

(define-public (submit-referral-request
  (issue-type (string-utf8 50))
  (language (string-ascii 10))
  (location-hash (buff 32))
  (expertise-tags (list 10 (string-utf8 20)))
  (notes (string-utf8 200)))
  (let ((user tx-sender)
        (criteria {issue-type: issue-type, language: language, location-hash: location-hash, expertise-tags: expertise-tags}))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (is-ok (is-user-registered user)) (err ERR-USER-NOT-REGISTERED))
    (asserts! (is-none (map-get? referrals {user: user})) (err ERR-REFERRAL-ALREADY-EXISTS))
    (asserts! (<= (len expertise-tags) MAX-CRITERIA-TAGS) (err ERR-INVALID-CRITERIA))
    (map-set referrals {user: user}
      {
        counselor: none,
        status: "pending",
        request-time: (block-height),
        match-time: none,
        expiry: (+ (block-height) REFERRAL-EXPIRY-BLOCKS),
        criteria: criteria,
        notes: notes
      })
    (var-set total-referrals (+ (var-get total-referrals) u1))
    (print {event: "referral-submitted", user: user, criteria: criteria})
    (ok true)))

(define-public (match-referral (user principal))
  (let ((referral (unwrap! (map-get? referrals {user: user}) (err ERR-REFERRAL-NOT-FOUND)))
        (criteria (get criteria referral)))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (or (is-eq tx-sender (var-get admin)) (is-eq tx-sender user)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status referral) "pending") (err ERR-INVALID-STATUS))
    (match (find-best-match criteria)
      counselor (begin
                  (asserts! (is-ok (is-counselor-verified counselor)) (err ERR-COUNSELOR-NOT-VERIFIED))
                  (match (map-get? counselor-availability {counselor: counselor})
                    avail (asserts! (and (get available avail) (< (get current-active avail) (get max-active avail))) (err ERR-NO-MATCH-FOUND))
                    (err ERR-COUNSELOR-NOT-VERIFIED))
                  (try! (increment-active counselor))
                  (map-set referrals {user: user}
                    (merge referral {counselor: (some counselor), status: "matched", match-time: (some (block-height))}))
                  (map-set active-matches {user: user, counselor: counselor}
                    {referral-id: (var-get total-referrals), status: "matched"})
                  (try! (pay-incentive counselor u50))
                  (print {event: "referral-matched", user: user, counselor: counselor})
                  (ok counselor))
      (err ERR-NO-MATCH-FOUND))))

(define-public (start-referral (user principal))
  (let ((referral (unwrap! (map-get? referrals {user: user}) (err ERR-REFERRAL-NOT-FOUND)))
        (counselor (unwrap! (get counselor referral) (err ERR-INVALID-STATUS))))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (is-eq tx-sender counselor) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status referral) "matched") (err ERR-INVALID-STATUS))
    (map-set referrals {user: user} (merge referral {status: "in-progress"}))
    (map-set active-matches {user: user, counselor: counselor}
      (merge (unwrap! (map-get? active-matches {user: user, counselor: counselor}) (err ERR-REFERRAL-NOT-FOUND))
        {status: "in-progress"}))
    (print {event: "referral-started", user: user, counselor: counselor})
    (ok true)))

(define-public (complete-referral (user principal))
  (let ((referral (unwrap! (map-get? referrals {user: user}) (err ERR-REFERRAL-NOT-FOUND)))
        (counselor (unwrap! (get counselor referral) (err ERR-INVALID-STATUS))))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (or (is-eq tx-sender user) (is-eq tx-sender counselor)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status referral) "in-progress") (err ERR-INVALID-STATUS))
    (try! (decrement-active counselor))
    (map-set referrals {user: user} (merge referral {status: "completed"}))
    (map-set active-matches {user: user, counselor: counselor}
      (merge (unwrap! (map-get? active-matches {user: user, counselor: counselor}) (err ERR-REFERRAL-NOT-FOUND))
        {status: "completed"}))
    (print {event: "referral-completed", user: user, counselor: counselor})
    (ok true)))

(define-public (dispute-referral (user principal) (reason (string-utf8 200)))
  (let ((referral (unwrap! (map-get? referrals {user: user}) (err ERR-REFERRAL-NOT-FOUND)))
        (counselor (unwrap! (get counselor referral) (err ERR-INVALID-STATUS))))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (or (is-eq tx-sender user) (is-eq tx-sender counselor)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-eq (get status referral) "in-progress") (err ERR-INVALID-STATUS))
    (map-set referrals {user: user} (merge referral {status: "disputed"}))
    (map-set active-matches {user: user, counselor: counselor}
      (merge (unwrap! (map-get? active-matches {user: user, counselor: counselor}) (err ERR-REFERRAL-NOT-FOUND))
        {status: "disputed"}))
    (print {event: "referral-disputed", user: user, counselor: counselor, reason: reason})
    (ok true)))

(define-public (update-counselor-availability
  (available bool)
  (max-active uint)
  (preferred-tags (list 10 (string-utf8 20)))
  (languages (list 5 (string-ascii 10)))
  (location-hash (buff 32))
  (rating uint))
  (let ((counselor tx-sender))
    (asserts! (not (var-get contract-paused)) (err ERR-PAUSED))
    (asserts! (is-ok (is-counselor-verified counselor)) (err ERR-COUNSELOR-NOT-VERIFIED))
    (asserts! (<= (len preferred-tags) MAX-CRITERIA-TAGS) (err ERR-INVALID-CRITERIA))
    (asserts! (<= max-active u10) (err ERR-INVALID-CRITERIA))
    (map-set counselor-availability {counselor: counselor}
      {
        available: available,
        max-active: max-active,
        current-active: (default-to u0 (get current-active (map-get? counselor-availability {counselor: counselor}))),
        preferred-tags: preferred-tags,
        languages: languages,
        location-hash: location-hash,
        rating: rating
      })
    (ok true)))

;; Read-Only Functions
(define-read-only (get-referral-details (user principal))
  (map-get? referrals {user: user}))

(define-read-only (get-counselor-availability (counselor principal))
  (map-get? counselor-availability {counselor: counselor}))

(define-read-only (get-active-match (user principal) (counselor principal))
  (map-get? active-matches {user: user, counselor: counselor}))

(define-read-only (is-contract-paused)
  (var-get contract-paused))

(define-read-only (get-total-referrals)
  (var-get total-referrals))