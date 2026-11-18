"""whats_new_images

Screenshot delle pagine del What's New. Restano solo finche' il messaggio
che le usa e' pubblicato: a ogni nuova pubblicazione si cancellano quelle
non piu' usate. Escluse dal backup ZIP.

Revision ID: f8c1d3e5a729
Revises: e2b4c6d8f013
Create Date: 2026-11-18 21:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f8c1d3e5a729'
down_revision: Union[str, Sequence[str], None] = 'e2b4c6d8f013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'whats_new_images',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('mime_type', sa.String(length=20), nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column(
            'created_by_id', sa.Integer(),
            sa.ForeignKey('users.id', ondelete='SET NULL'),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_table('whats_new_images')
