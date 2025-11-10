;; Registry.clar

(define-constant ERR-UNAUTHORIZED u100)
(define-constant ERR-TITLE-NOT-FOUND u101)
(define-constant ERR-PARCEL-EXISTS u102)
(define-constant ERR-INVALID-PARCEL-ID u103)
(define-constant ERR-INVALID-COORDINATES u104)
(define-constant ERR-INVALID-AREA u105)
(define-constant ERR-INVALID-HASH u106)
(define-constant ERR-REGISTRY-LOCKED u107)
(define-constant ERR-INVALID-OWNER u108)
(define-constant ERR-MINT-FAILED u109)

(define-data-var registry-active bool true)
(define-data-var admin principal tx-sender)

(define-map registered-parcels
  (string-ascii 64)
  {
    title-id: uint,
    owner: principal,
    registered-at: uint,
    verified: bool
  }
)

(define-map title-to-parcel uint (string-ascii 64))

(define-read-only (is-registry-active)
  (var-get registry-active)
)

(define-read-only (get-parcel-info (parcel-id (string-ascii 64)))
  (map-get? registered-parcels parcel-id)
)

(define-read-only (get-parcel-by-title (title-id uint))
  (map-get? title-to-parcel title-id)
)

(define-read-only (get-admin)
  (ok (var-get admin))
)

(define-private (is-admin)
  (is-eq tx-sender (var-get admin))
)

(define-private (validate-parcel-id (id (string-ascii 64)))
  (and (> (len id) u0) (<= (len id) u64))
)

(define-private (validate-coordinates (coords (string-ascii 128)))
  (and (> (len coords) u0) (<= (len coords) u128))
)

(define-private (validate-area (area uint))
  (> area u0)
)

(define-private (validate-hash (hash (buff 32)))
  (is-eq (len hash) u32)
)

(define-public (register-parcel
  (parcel-id (string-ascii 64))
  (gps-coordinates (string-ascii 128))
  (area-sqft uint)
  (legal-hash (buff 32))
  (initial-owner principal)
)
  (let (
    (existing (map-get? registered-parcels parcel-id))
  )
    (asserts! (is-registry-active) (err ERR-REGISTRY-LOCKED))
    (asserts! (is-none existing) (err ERR-PARCEL-EXISTS))
    (asserts! (validate-parcel-id parcel-id) (err ERR-INVALID-PARCEL-ID))
    (asserts! (validate-coordinates gps-coordinates) (err ERR-INVALID-COORDINATES))
    (asserts! (validate-area area-sqft) (err ERR-INVALID-AREA))
    (asserts! (validate-hash legal-hash) (err ERR-INVALID-HASH))
    (asserts! (not (is-eq initial-owner tx-sender)) (err ERR-INVALID-OWNER))

    (let ((title-id (try! (contract-call? .LandTitleNFT mint-title parcel-id gps-coordinates area-sqft legal-hash initial-owner))))
      (map-set registered-parcels parcel-id
        {
          title-id: title-id,
          owner: initial-owner,
          registered-at: stacks-height,
          verified: false
        }
      )
      (map-set title-to-parcel title-id parcel-id)
      (ok title-id)
    )
  )
)

(define-public (verify-parcel (parcel-id (string-ascii 64)))
  (let ((parcel (unwrap! (map-get? registered-parcels parcel-id) (err ERR-TITLE-NOT-FOUND))))
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (map-set registered-parcels parcel-id
      (merge parcel { verified: true })
    )
    (ok true)
  )
)

(define-public (update-parcel-owner (parcel-id (string-ascii 64)) (new-owner principal))
  (let (
    (parcel (unwrap! (map-get? registered-parcels parcel-id) (err ERR-TITLE-NOT-FOUND)))
    (title-id (get title-id parcel))
  )
    (asserts! (is-admin) (err ERR-UNAUTHORIZED))
    (asserts! (not (is-eq new-owner (get owner parcel))) (err ERR-INVALID-OWNER))
    
    (try! (contract-call? .LandTitleNFT transfer-title title-id new-owner))
    
    (map-set registered-parcels parcel-id
      (merge parcel { owner: new-owner })
    )
    (ok true)
  )
)

(define-public (pause-registry)
  (begin
    (asserts! (is-admin) (err ERR_UNAUTHORIZED))
    (var-set registry-active false)
    (ok true)
  )
)

(define-public (resume-registry)
  (begin
    (asserts! (is-admin) (err ERR_UNAUTHORIZED))
    (var-set registry-active true)
    (ok true)
  )
)

(define-public (transfer-admin (new-admin principal))
  (begin
    (asserts! (is-admin) (err ERR_UNAUTHORIZED))
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (update-metadata-via-registry
  (parcel-id (string-ascii 64))
  (new-gps (string-ascii 128))
  (new-area uint)
  (new-hash (buff 32))
)
  (let (
    (parcel (unwrap! (map-get? registered-parcels parcel-id) (err ERR-TITLE-NOT-FOUND)))
    (title-id (get title-id parcel))
    (current-owner (get owner parcel))
  )
    (asserts! (or (is-eq tx-sender current-owner) (is-admin)) (err ERR_UNAUTHORIZED))
    (asserts! (validate-coordinates new-gps) (err ERR-INVALID-COORDINATES))
    (asserts! (validate-area new-area) (err ERR-INVALID-AREA))
    (asserts! (validate-hash new-hash) (err ERR-INVALID-HASH))

    (try! (contract-call? .LandTitleNFT update-metadata title-id new-gps new-area new-hash))
    (ok true)
  )
)