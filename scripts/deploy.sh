#!/usr/bin/env sh
# Uploads the built site (dist/) to the S3 website bucket.
# Hashed assets are cached for a year; index.html and the other files are revalidated on every visit.
# Old files are removed last, so visitors never see a half-updated site.
set -eu
BUCKET="${S3_BUCKET:?set S3_BUCKET to the bucket name}"

aws s3 sync dist/assets "s3://$BUCKET/assets" --cache-control "public, max-age=31536000, immutable"
aws s3 sync dist "s3://$BUCKET" --exclude "assets/*" --cache-control "no-cache"
aws s3 sync dist "s3://$BUCKET" --delete --size-only
