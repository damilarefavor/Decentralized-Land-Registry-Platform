;; Transfer.clar

(define-constant ERR-UNAUTHORIZED u100)
(define-constant ERR-TITLE-NOT-FOUND u101)
(define-constant ERR-INVALID-STATUS u102)
(define-constant ERR-TRANSFER-LOCKED u103)
(define-constant ERR-INVALID-BUYER u104)
(define-constant ERR-FEE-TRANSFER-FAILED u105)
(define-constant ERR-INSUFFICIENT-FEE u106)
(define-constant ERR-INVALID-FEE u107)
(define-constant ERR-NOT-OWNER u108)

(define-data-var transfer-fee uint u5000000)
(define-data-var fee-recipient principal tx-sender)
(define-data-var transfer-enabled bool true)

(define-map active-transfers
  uint
  {
    title-id: uint,
    buyer: principal,
    price: uint,
    initiated-at: uint,
    status: (string-ascii 20)
  }
)

(define-map transfer-history
  uint
  (list 50 {
    from: principal,
    to: principal,
    price: uint,
    timestamp: uint
  })
)

(define-read-only (get-transfer-fee)
  (ok (var-get transfer-fee))
)

(define-read-only (get-fee-recipient)
  (ok (var-get fee-recipient))
)

(define-read-only (get-active-transfer (title-id uint))
  (map-get? active-transfers title-id)
)

(define-read-only (get-transfer-history (title-id uint))
  (map-get? transfer-history title-id)
)

(define-read-only (is-transfer-enabled)
  (var-get transfer-enabled)
)

(define-private (is-admin)
  (is-eq tx-sender (contract-call? .admin get-admin))
)

(define-private (is-valid-status (status (string-ascii 20)))
  (or
    (is-eq status "active")
    (is-eq status "transferred")
    (is-eq status "disputed")
    (is-eq status "mortgaged")
  )
)

(define-public (initiate-transfer
  (title-id uint)
  (buyer principal)
  (price uint)
)
  (let (
    (current-owner (unwrap! (contract-call? .LandTitleNFT get-owner title-id) (err ERR-TITLE-NOT-FOUND)))
    (current-status (unwrap! (contract-call? .LandTitleNFT get-status title-id) (err ERR-TITLE-NOT-FOUND)))
    (existing-transfer (map-get? active-transfers title-id))
  )
    (asserts! (is-transfer-enabled) (err ERR-TRANSFER-LOCKED))
    (asserts! (is-eq tx-sender current-owner) (err ERR-NOT-OWNER))
    (asserts! (is-eq current-status "active") (err ERR-INVALID-STATUS))
    (asserts! (is-none existing-transfer) (err ERR-TRANSFER-LOCKED))
    (asserts! (not (is-eq buyer tx-sender)) (err ERR-INVALID-BUYER))
    (asserts! (>= price u0) (err ERR-INVALID-FEE))

    (map-set active-transfers title-id
      {
        title-id: title-id,
        buyer: buyer,
        price: price,
        initiated-at: stacks-height,
        status: "pending"
      }
    )
    (ok true)
  )
)

(define-public (accept-transfer (title-id uint))
  (let (
    (transfer (unwrap! (map-get? active-transfers title-id) (err ERR-TITLE-NOT-FOUND)))
    (buyer (get buyer transfer))
    (price (get price transfer))
    (current-owner (unwrap! (contract-call? .LandTitleNFT get-owner title-id) (err ERR-TITLE-NOT-FOUND)))
    (fee (var-get transfer-fee))
  )
    (asserts! (is-eq tx-sender buyer) (err ERR-UNAUTHORIZED))
    (asserts! (is-eq (get status transfer) "pending") (err ERR-INVALID-STATUS))

    (try! (stx-transfer? fee tx-sender (var-get fee-recipient)))
    (try! (contract-call? .LandTitleNFT transfer-title title-id buyer))

    (let ((history (default-to (list) (map-get? transfer-history title-id))))
      (map-set transfer-history title-id
        (unwrap! (as-max-len? (append history {
          from: current-owner,
          to: buyer,
          price: price,
          timestamp: stacks-height
        }) u50) (list))
      )
    )

    (map-delete active-transfers title-id)
    (ok true)
  )
)

(define-public (cancel-transfer (title-id uint))
  (let (
    (transfer (unwrap! (map-get? active-transfers title-id) (err ERR-TITLE-NOT-FOUND)))
    (current-owner (unwrap! (contract-call? .LandTitleNFT get-owner title-id) (err ERR-TITLE-NOT-FOUND)))
  )
    (asserts! (or (is-eq tx-sender current-owner) (is-eq tx-sender (get buyer transfer))) (err ERR-UNAUTHORIZED))
    (map-delete active-transfers title-id)
    (ok true)
  )
)

(define-public (set-transfer-fee (new-fee uint))
  (begin
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (var-set transfer-fee new-fee)
    (ok true)
  )
)

(define-public (set-fee-recipient (new-recipient principal))
  (begin
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (var-set fee-recipient new-recipient)
    (ok true)
  )
)

(define-public (toggle-transfer-enabled)
  (begin
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (var-set transfer-enabled (not (var-get transfer-enabled)))
    (ok (var-get transfer-enabled))
  )
)

(define-public (force-cancel-transfer (title-id uint))
  (begin
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (map-delete active-transfers title-id)
    (ok true)
  )
)