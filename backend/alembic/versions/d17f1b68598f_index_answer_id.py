"""indici su examples.answer_id e answer_motivations.answer_id

Revision ID: d17f1b68598f
Revises: e8a2c4f6b931
Create Date: 2026-11-27 22:30:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = 'd17f1b68598f'
down_revision: Union[str, Sequence[str], None] = 'e8a2c4f6b931'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(op.f('ix_examples_answer_id'), 'examples', ['answer_id'], unique=False)
    op.create_index(op.f('ix_answer_motivations_answer_id'), 'answer_motivations', ['answer_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_answer_motivations_answer_id'), table_name='answer_motivations')
    op.drop_index(op.f('ix_examples_answer_id'), table_name='examples')
