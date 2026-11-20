"""toglie language_parameter_statuses.is_unsure (vecchio pulsante "Unsure -> Next", non più usato)

Revision ID: e8a2c4f6b931
Revises: d7f1a3c5e824
Create Date: 2026-11-20 23:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e8a2c4f6b931'
down_revision: Union[str, Sequence[str], None] = 'd7f1a3c5e824'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_column('language_parameter_statuses', 'is_unsure')


def downgrade() -> None:
    op.add_column('language_parameter_statuses', sa.Column('is_unsure', sa.Boolean(), nullable=True))
