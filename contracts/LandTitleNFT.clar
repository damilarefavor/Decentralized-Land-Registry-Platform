(define-constant ERR-UNAUTHORIZED u100)
(define-constant ERR-TITLE-EXISTS u101)
(define-constant ERR-TITLE-NOT-FOUND u102)
(define-constant ERR-INVALID-PARCEL-ID u103)
(define-constant ERR-INVALID-COORDINATES u104)
(define-constant ERR-INVALID-AREA u105)
(define-constant ERR-INVALID-HASH u106)
(define-constant ERR-INVALID-STATUS u107)
(define-constant ERR-TRANSFER-FAILED u108)
(define-constant ERR-NOT-OWNER u109)
(define-constant ERR-STATUS-LOCKED u110)
(define-constant ERR-INVALID-NEW-OWNER u111)

(define-non-fungible-token land-title uint)

(define-data-var next-title-id uint u1)

(define-map title-metadata
  uint
  {
    parcel-id: (string-ascii 64),
    gps-coordinates: (string-ascii 128),
    area-sqft: uint,
    legal-description-hash: (buff 32),
    current-owner: principal,
    registration-timestamp: uint,
    status: (string-ascii 20),
    transfer-history: (list 20 uint)
  }
)

(define-map parcel-index (string-ascii 64) uint)

(define-read-only (get-title (title-id uint))
  (map-get? title-metadata title-id)
)

(define-read-only (get-title-id-by-parcel (parcel-id (string-ascii 64)))
  (map-get? parcel-index parcel-id)
)

(define-read-only (get-owner (title-id uint))
  (match (get-title title-id)
    metadata (some (get current-owner metadata))
    none
  )
)

(define-read-only (get-status (title-id uint))
  (match (get-title title-id)
    metadata (some (get status metadata))
    none
  )
)

(define-private (is-valid-parcel-id (parcel-id (string-ascii 64)))
  (and (> (len parcel-id) u0) (<= (len parcel-id) u64))
)

(define-private (is-valid-coordinates (coords (string-ascii 128)))
  (and (> (len coords) u0) (<= (len coords) u128))
)

(define-private (is-valid-area (area uint))
  (> area u0)
)

(define-private (is-valid-hash (hash (buff 32)))
  true
)

(define-private (is-valid-status (status (string-ascii 20)))
  (or
    (is-eq status "active")
    (is-eq status "disputed")
    (is-eq status "mortgaged")
    (is-eq status "transferred")
    (is-eq status "inactive")
  )
)

(define-private (is-title-owner (title-id uint) (caller principal))
  (match (get-title title-id)
    metadata (is-eq (get current-owner metadata) caller)
    false
  )
)

(define-private (update-status (title-id uint) (new-status (string-ascii 20)))
  (match (get-title title-id)
    metadata
      (ok (map-set title-metadata title-id
        (merge metadata { status: new-status })
      ))
    (err ERR-TITLE-NOT-FOUND)
  )
)

(define-public (mint-title
  (parcel-id (string-ascii 64))
  (gps-coordinates (string-ascii 128))
  (area-sqft uint)
  (legal-description-hash (buff 32))
  (initial-owner principal)
)
  (let (
    (title-id (var-get next-title-id))
  )
    (asserts! (is-valid-parcel-id parcel-id) (err ERR-INVALID-PARCEL-ID))
    (asserts! (is-valid-coordinates gps-coordinates) (err ERR-INVALID-COORDINATES))
    (asserts! (is-valid-area area-sqft) (err ERR-INVALID-AREA))
    (asserts! (is-valid-hash legal-description-hash) (err ERR-INVALID-HASH))
    (asserts! (is-none (map-get? parcel-index parcel-id)) (err ERR-TITLE-EXISTS))
    (try! (nft-mint? land-title title-id initial-owner))
    (map-set title-metadata title-id
      {
        parcel-id: parcel-id,
        gps-coordinates: gps-coordinates,
        area-sqft: area-sqft,
        legal-description-hash: legal-description-hash,
        current-owner: initial-owner,
        registration-timestamp: stacks-height,
        status: "active",
        transfer-history: (list)
      }
    )
    (map-set parcel-index parcel-id title-id)
    (var-set next-title-id (+ title-id u1))
    (ok title-id)
  )
)

(define-public (transfer-title (title-id uint) (new-owner principal))
  (let (
    (current-metadata (unwrap! (get-title title-id) (err (err ERR-TITLE-NOT-FOUND))))
    (current-status (get status current-metadata))
  )
    (asserts! (is-title-owner title-id tx-sender) (err ERR-NOT-OWNER))
    (asserts! (not (is-eq current-status "disputed")) (err ERR-STATUS-LOCKED))
    (asserts! (not (is-eq current-status "inactive")) (err ERR-STATUS-LOCKED))
    (asserts! (not (is-eq new-owner tx-sender)) (err ERR-INVALID-NEW-OWNER))
    (try! (nft-transfer? land-title title-id tx-sender new-owner))
    (map-set title-metadata title-id
      (merge current-metadata
        {
          current-owner: new-owner,
          status: "transferred",
          transfer-history: (unwrap! (as-max-len? (append (get transfer-history current-metadata) stacks-height) u20) (list))
        }
      )
    )
    (ok true)
  )
)

(define-public (update-title-status (title-id uint) (new-status (string-ascii 20)))
  (let (
    (metadata (unwrap! (get-title title-id) (err (err ERR-TITLE-NOT-FOUND))))
  )
    (asserts! (is-valid-status new-status) (err ERR-INVALID-STATUS))
    (asserts! (or (is-title-owner title-id tx-sender) (is-eq tx-sender (contract-call? .admin get-admin))) (err ERR-UNAUTHORIZED))
    (map-set title-metadata title-id
      (merge metadata { status: new-status })
    )
    (ok true)
  )
)

(define-public (burn-title (title-id uint))
  (let (
    (metadata (unwrap! (get-title title-id) (err (err ERR-TITLE-NOT-FOUND))))
    (parcel-id (get parcel-id metadata))
  )
    (asserts! (is-title-owner title-id tx-sender) (err ERR-NOT-OWNER))
    (asserts! (is-eq (get status metadata) "inactive") (err ERR-STATUS-LOCKED))
    (try! (nft-burn? land-title title-id tx-sender))
    (map-delete title-metadata title-id)
    (map-delete parcel-index parcel-id)
    (ok true)
  )
)

(define-public (update-metadata
  (title-id uint)
  (new-gps (string-ascii 128))
  (new-area uint)
  (new-hash (buff 32))
)
  (let (
    (metadata (unwrap! (get-title title-id) (err (err ERR-TITLE-NOT-FOUND))))
  )
    (asserts! (is-title-owner title-id tx-sender) (err ERR-NOT-OWNER))
    (asserts! (is-valid-coordinates new-gps) (err ERR-INVALID-COORDINATES))
    (asserts! (is-valid-area new-area) (err ERR-INVALID-AREA))
    (asserts! (is-valid-hash new-hash) (err ERR-INVALID-HASH))
    (map-set title-metadata title-id
      (merge metadata
        {
          gps-coordinates: new-gps,
          area-sqft: new-area,
          legal-description-hash: new-hash
        }
      )
    )
    (ok true)
  )
)